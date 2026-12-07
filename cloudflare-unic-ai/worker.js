// UNIC AI — recebe pedidos do site, confere a senha e chama a ModelsLab
// ou a Runware (só o GPT Image 2.6, cobrado por imagem).
// As chaves (MODELSLAB_API_KEY, RUNWARE_API_KEY) e a senha única da equipe (TEAM_PASSWORD) são segredos do Worker.
import { DurableObject } from "cloudflare:workers";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Range",
  "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
};
const json = (obj, status = 200) => Response.json(obj, { status, headers: { ...CORS, "Cache-Control": "no-store" } });

// Lista fechada: o que não está aqui não é gerado. "tipo" define o limite diário.
const MODELOS = {
  "flux-3-klein": { tipo: "imagem", montar: imagem },
  "flux-2-dev": { tipo: "imagem", montar: imagem },
  "z-image-turbo": { tipo: "imagem", montar: imagem },
  "gpt-image-2.6": { tipo: "gpt", montar: gptImagem },
  "gpt-sketch-render": { tipo: "gpt", semPrompt: true, montar: gptSketch },
  "gpt-sketch-show": { tipo: "gpt", semPrompt: true, montar: gptSketch },
  "background-remover-1": { tipo: "imagem", semPrompt: true, montar: removerFundo },
  "interior": { tipo: "imagem", semPrompt: true, montar: arquitetura },
  "Interior-Mixer": { tipo: "imagem", semPrompt: true, montar: arquitetura },
  "scenario-changer": { tipo: "imagem", semPrompt: true, montar: arquitetura },
  "floor-planning": { tipo: "imagem", semPrompt: true, montar: arquitetura },
  "sketch-renderer": { tipo: "imagem", semPrompt: true, montar: arquitetura },
  "interior_object_removal": { tipo: "imagem", semPrompt: true, montar: removerObjeto },
  "h3-minimax-t2v-fast": { tipo: "video", montar: h3Texto },
  "h3-minimax-ref-to-video-fast": { tipo: "video", montar: h3Referencias },
  "h3-minimax-start-end-frame": { tipo: "video", montar: h3InicioFim },
  "ltx-2.3": { tipo: "video", montar: ltx },
  "drama-3": { tipo: "audio", montar: narracao },
  "sfx": { tipo: "audio", montar: efeitoSonoro },
  "vocal_isolator": { tipo: "audio", semPrompt: true, montar: separarVoz },
  "speech-to-text": { tipo: "texto", semPrompt: true, montar: transcrever },
};
const IDIOMAS = ["pt", "en", "es", "fr"];
const PROPORCOES = ["1:1", "16:9", "9:16", "4:3", "3:4"];
const REF_MAX = 8 * 1024 * 1024;
const CORPO_MAX = 45 * 1024 * 1024;
const ARQUIVO_MAX = 95 * 1024 * 1024;
const HORA = 3600e3;
const PASSO = 6e3; // de quanto em quanto tempo a fila confere as gerações
const FILA_MAX = 30;
const TIPOS_HISTORICO = ["image", "video", "thumbnail", "render", "background", "narration", "audio", "sfx", "transcription"];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const numero = (v, padrao) => (Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : padrao);
const limitar = (v, min, max) => Math.max(min, Math.min(max, Math.round(numero(v, min))));

class Falha extends Error {
  // motivo: detalhe técnico, só para o registro de falhas.
  constructor(mensagem, status = 400, motivo = null) {
    super(mensagem);
    this.status = status;
    this.motivo = motivo;
  }
}

// Lado maior, testado nos outros apps: só o FLUX 3 Klein passa de 1024, e só a partir de texto.
const LADO_MAX = { "flux-3-klein": 2048 };

function dimensoes(proporcao, lado = 1024) {
  const [w, h] = proporcao.split(":").map(Number);
  const r = w / h;
  const menor = (x) => Math.max(512, Math.round(x / 16) * 16);
  return r >= 1 ? { width: lado, height: menor(lado / r) } : { width: menor(lado * r), height: lado };
}

// ---------- Pedidos por modelo (d = dados validados, refs = URLs das imagens) ----------
function imagem(modelo, d, refs) {
  const corpo = { model_id: modelo, prompt: d.prompt, samples: 1, enhance_prompt: false, ...dimensoes(d.proporcao, refs.length ? 1024 : LADO_MAX[modelo]) };
  return refs.length
    ? { rota: "images/img2img", corpo: { ...corpo, init_image: refs, strength: 0.8 } }
    : { rota: "images/text2img", corpo };
}

function removerFundo(modelo, d, refs) {
  if (refs.length !== 1) throw new Falha("Envie uma imagem para remover o fundo.");
  return { rota: "image_editing/removebg_mask", corpo: { model_id: modelo, image: refs[0], only_mask: false, inverse_mask: false, base64: "no" } };
}

// Arquitetura e Decoração: parâmetros testados ao vivo no outro app.
const ARQ_NEGATIVO = "blurry, low resolution, bad lighting, poorly drawn furniture, distorted proportions, messy room, unrealistic colors, low detail, pixelated, artifacts, oversaturated, cartoonish, out of frame, duplicate objects";
// "dessert" é assim mesmo na API.
const CENARIOS = { plain: "plain", beach: "beach", desert: "dessert", taiga: "taiga" };
const ARQUITETURA = {
  "interior": {
    rota: "interior/make",
    base: "Ultra-realistic interior design photo of the same room, same walls, windows and perspective. ",
    extra: { strength: 0.7, guidance_scale: 7.5, negative_prompt: ARQ_NEGATIVO },
  },
  "Interior-Mixer": {
    rota: "interior/interior_mixer",
    base: "Add the object from the object image to a good position in the room image, realistic scale, lighting and shadows. ",
    extra: { width: 1024, height: 1024 },
  },
  "scenario-changer": {
    rota: "interior/scenario_changer",
    base: "Same house exterior, same architecture, realistic photo, natural light. ",
    extra: { strength: 0.99, guidance_scale: 7.5, num_inference_steps: 31, negative_prompt: ARQ_NEGATIVO },
  },
  "floor-planning": {
    rota: "interior/floor_planning",
    base: "Rendered floor plan of the layout, top view, white background, furnished rooms, realistic textures, best quality. ",
    extra: { strength: 0.7, guidance_scale: 8, scenario: "plain" },
  },
  "sketch-renderer": {
    rota: "interior/sketch_rendering",
    base: "Ultra-realistic architectural photo of this sketch, real materials, natural light. ",
    extra: { strength: 0.45, guidance_scale: 7.5, num_inference_steps: 31 },
  },
};

function arquitetura(modelo, d, refs) {
  const f = ARQUITETURA[modelo];
  const objeto = modelo === "Interior-Mixer";
  if (refs.length !== (objeto ? 2 : 1)) throw new Falha(objeto ? "Envie a foto do ambiente e a do objeto." : "Envie uma imagem.");
  return {
    rota: f.rota,
    corpo: {
      model_id: modelo,
      init_image: refs[0],
      prompt: (f.base + d.prompt).slice(0, 2000),
      ...f.extra,
      ...(objeto ? { object_image: refs[1] } : {}),
      ...(modelo === "scenario-changer" ? { scenario: Object.hasOwn(CENARIOS, d.cenario) ? CENARIOS[d.cenario] : "plain" } : {}),
    },
  };
}

function removerObjeto(modelo, d, refs) {
  if (refs.length !== 1) throw new Falha("Envie uma imagem.");
  if (!d.prompt) throw new Falha("Escreva o que deve sair da foto.");
  return { rota: "interior/object_removal", corpo: { model_id: modelo, init_image: refs[0], object_name: d.prompt.slice(0, 300) } };
}

// ---------- GPT Image 2.6 (Runware) ----------
// Nenhum lado passa de 1500 px, para controlar o custo. A API pede múltiplos de 16 (daí 1488) e no máximo 3:1.
function tamanhoGPT(aspecto) {
  const r = Math.max(0.35, Math.min(2.9, aspecto));
  const menor = (x) => Math.round(x / 16) * 16;
  return r >= 1 ? { width: 1488, height: menor(1488 / r) } : { width: menor(1488 * r), height: 1488 };
}

function tarefaGPT(prompt, aspecto, esforco, refs) {
  return {
    runware: {
      taskType: "imageInference",
      model: "openai:gpt-image@2.6-flare",
      positivePrompt: prompt,
      ...tamanhoGPT(aspecto),
      numberResults: 1,
      outputType: ["URL"],
      outputFormat: "PNG",
      deliveryMethod: "async",
      settings: { thinkingLevel: esforco, quality: esforco, moderation: "auto", background: "auto" },
      ...(refs.length ? { inputs: { referenceImages: refs } } : {}),
    },
  };
}

function gptImagem(modelo, d, refs) {
  const [w, h] = d.proporcao.split(":").map(Number);
  return tarefaGPT(d.prompt, w / h, d.esforco, refs);
}

const SKETCH_FIEL = "Keep exactly the same camera angle, framing, perspective, proportions and position of every element drawn. Do not add, remove or move structures. Remove sketch lines, paper texture, handwritten notes and dimension marks. ";
const GPT_SKETCH = {
  "gpt-sketch-render": "Turn this sketch into an ultra-realistic architectural photograph of the finished project. " + SKETCH_FIEL + "Real materials, accurate textures, natural light, soft shadows, professional architectural photography.",
  "gpt-sketch-show": "Turn this stage design sketch into an ultra-realistic photograph of the finished concert stage, built and running during a live show. " + SKETCH_FIEL + "Render the drawn elements with real show materials: LED panels lit with vivid content, aluminium truss, risers, stage floor with reflections, moving lights with visible beams, light haze. Realistic scale, professional concert photography.",
};

function gptSketch(modelo, d, refs) {
  if (refs.length !== 1) throw new Falha("Envie o esboço.");
  return tarefaGPT(GPT_SKETCH[modelo] + (d.prompt ? ` Details requested by the designer: ${d.prompt}` : ""), d.aspecto, d.esforco, refs);
}

// Sem isto o H3 costuma inventar narração quando o prompt não pede fala.
const PEDE_FALA = /["“”«»]|(^|[^\p{L}])(diz|dizem|dizendo|fala|falam|falando|conversa|canta|cantando|grita|sussurra|narra|narrador|narração|locução|locutor|diálogo|says?|speak|speaks|speaking|talk|talks|talking|sing|sings|singing|narrator|narration|dialogue|voice.?over)(?=$|[^\p{L}])/iu;
const SEM_FALA = " Audio: only natural ambient sound and sound effects of the scene. No narrator, no voice-over, no speech, no dialogue, no singing.";
const PRIMEIRO_QUADRO = "Use Image 1 as the exact first frame of the video: same composition, framing, subject and colors. ";
const promptH3 = (p) => (PEDE_FALA.test(p) ? p : p + SEM_FALA);

function h3Texto(modelo, d, refs) {
  if (refs.length) throw new Falha("O H3 Fast Texto não usa imagens. Escolha o H3 Fast Referências.");
  return { rota: "video/text2video", corpo: { model_id: modelo, prompt: promptH3(d.prompt), duration: limitar(d.duracao, 5, 15), resolution: "768p" } };
}

function h3Referencias(modelo, d, refs) {
  if (!refs.length) throw new Falha("Adicione uma imagem de Referência ou um Frame Inicial.");
  return {
    rota: "video/img2video",
    corpo: {
      model_id: modelo,
      prompt: (d.primeiroQuadro ? PRIMEIRO_QUADRO : "") + promptH3(d.prompt),
      duration: limitar(d.duracao, 5, 15),
      resolution: "768p",
      init_image: refs,
      init_video: [],
      init_audio: [],
    },
  };
}

// O único H3 que recebe o quadro final de verdade: exatamente duas imagens, a primeira e a última.
function h3InicioFim(modelo, d, refs) {
  if (refs.length !== 2) throw new Falha("Adicione o Frame Inicial e o Frame Final.");
  return {
    rota: "video/img2video",
    corpo: { model_id: modelo, prompt: promptH3(d.prompt), duration: limitar(d.duracao, 5, 15), resolution: "768P", init_image: refs },
  };
}

function ltx(modelo, d, refs) {
  if (refs.length) throw new Falha("O LTX 2.3 gera só a partir de texto. Para usar imagens, escolha o H3 Fast Referências.");
  return {
    rota: "video/text2video_ultra",
    corpo: { model_id: modelo, prompt: d.prompt, resolution: ["16:9", "9:16", "1:1"].includes(d.proporcao) ? d.proporcao : "16:9", duration: limitar(d.duracao, 5, 12) },
  };
}

// Drama 3: lê o texto com a voz da amostra enviada.
function narracao(modelo, d) {
  if (d.prompt.length > 700) throw new Falha("O texto da narração pode ter até 700 caracteres.");
  if (!/\.audio$/.test(d.arquivo || "")) throw new Falha("Envie um áudio de 4 a 30 segundos com a voz.");
  return { rota: "voice/text_to_audio", corpo: { model_id: modelo, prompt: d.prompt, init_audio: d.arquivo, language: "brazilian portuguese", max_new_tokens: 2028 } };
}

function efeitoSonoro(modelo, d) {
  return { rota: "voice/sfx", corpo: { model_id: modelo, prompt: d.prompt.slice(0, 1000), duration: limitar(d.duracao, 3, 15), output_format: "mp3" } };
}

function separarVoz(modelo, d) {
  if (!d.arquivo) throw new Falha("Envie um arquivo de áudio ou vídeo.");
  return { rota: "voice/vocal_isolator", corpo: { model_id: modelo, [/\.video$/.test(d.arquivo) ? "init_video" : "init_audio"]: d.arquivo } };
}

function transcrever(modelo, d) {
  if (!d.arquivo) throw new Falha("Envie um arquivo de áudio.");
  return { rota: "voice/speech_to_text", corpo: { model_id: modelo, init_audio: d.arquivo, language: IDIOMAS.includes(d.idioma) ? d.idioma : "pt", timestamp_level: null } };
}

// ---------- ModelsLab ----------
const baseML = (env) => env.MODELSLAB_API || "https://modelslab.com/api/v6/";

async function postML(env, url, corpo = {}) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...corpo, key: env.MODELSLAB_API_KEY }),
  }).catch(() => null);
  if (!r) return { status: "error", temporario: true, message: "a ModelsLab não respondeu" };
  const j = await r.json().catch(() => ({ status: "error", temporario: r.status >= 500, message: `HTTP ${r.status}` }));
  if (r.status === 429 || j.code === "rate_limited" || /rate.?limit|too many|concurren/i.test(String(j.message || ""))) {
    return { ...j, status: "error", temporario: true };
  }
  return r.ok || j.status === "error" ? j : { status: "error", message: `HTTP ${r.status}`, temporario: r.status >= 500 };
}

// A chave vai no corpo da consulta, então só consultamos a própria ModelsLab.
function urlConsulta(env, dados, rota) {
  try {
    const u = new URL(dados.fetch_result);
    const oficial = u.protocol === "https:" && !u.port && (u.hostname === "modelslab.com" || u.hostname.endsWith(".modelslab.com"));
    if (oficial || u.origin === new URL(baseML(env)).origin) return u.toString();
  } catch {
    /* tenta pelo id */
  }
  return /^\d+$/.test(String(dados.id ?? "")) ? `${baseML(env)}${rota.split("/")[0]}/fetch/${dados.id}` : null;
}

function interpretar(dados) {
  const status = String(dados.status || "").toLowerCase();
  if (status === "success") {
    // A separação de voz devolve mais de um arquivo: guardamos todos, um por linha.
    for (const lista of [dados.output, dados.proxy_links, dados.future_links]) {
      const urls = [lista].flat().filter((u) => typeof u === "string" && /^https?:\/\/\S+$/.test(u));
      if (urls.length) return { estado: "pronto", url: urls.join("\n") };
    }
    const texto = [dados.output].flat().map((t) => (typeof t === "string" ? t : t?.text || "")).join("\n").trim();
    if (texto) return { estado: "pronto", url: `texto:${texto}` };
    // "success" sem arquivo: o resultado ainda está sendo salvo; seguimos consultando.
  }
  if (status === "error" || status === "failed") {
    const bruto = dados.message || dados.messege || dados.error || "sem detalhes";
    const motivo = (typeof bruto === "string" ? bruto : JSON.stringify(bruto)).slice(0, 300);
    return { estado: "falhou", motivo, temporario: !!dados.temporario || /try again|server (is )?busy|overloaded|temporar/i.test(motivo) };
  }
  return { estado: "gerando" };
}

// ---------- Runware ----------
async function postRunware(env, tarefa) {
  const r = await fetch(env.RUNWARE_API || "https://api.runware.ai/v1", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.RUNWARE_API_KEY}` },
    body: JSON.stringify([tarefa]),
    signal: AbortSignal.timeout(60e3),
  }).catch(() => null);
  // incerto: o pedido pode ter chegado e estar sendo cobrado.
  if (!r) return { estado: "falhou", temporario: true, incerto: true, motivo: "a Runware não respondeu" };
  const j = await r.json().catch(() => null);
  const erro = [j?.errors ?? j?.error].flat().filter(Boolean)[0];
  if (erro || !r.ok) {
    const motivo = `HTTP ${r.status} ${typeof erro === "string" ? erro : [erro?.code, erro?.message].filter(Boolean).join(": ")}`.trim().slice(0, 300);
    return { estado: "falhou", motivo, temporario: r.status === 429 || r.status >= 500 || /rate.?limit|too many|concurren/i.test(motivo), incerto: r.status >= 500 };
  }
  const item = [j?.data].flat().find((d) => d?.taskUUID === tarefa.taskUUID);
  return /^https?:\/\/\S+$/.test(item?.imageURL || "") ? { estado: "pronto", url: item.imageURL } : { estado: "gerando" };
}

function mensagemRunware(motivo) {
  if (/nsfw|safety|prohibited|moderat|content.?policy/i.test(motivo)) return "A IA bloqueou este conteúdo. Mude o prompt ou a imagem.";
  if (/HTTP 40[123]\b|api.?key|unauthor|credit|balance|billing/i.test(motivo)) return "Problema na conta da Runware (chave ou créditos). Avise o administrador.";
  return "O GPT Image 2.6 não conseguiu gerar. Tente de novo ou troque o modelo.";
}

// O id da tarefa na Runware é o mesmo daqui: se a conexão cair no envio, a imagem paga
// ainda é encontrada na consulta, em vez de ser pedida (e cobrada) outra vez.
async function enviarRunware(env, controle, id, tarefa) {
  const r = await postRunware(env, { ...tarefa, taskUUID: id });
  if (r.estado === "pronto") return entregar(env, controle, id, "gpt", r.url);
  if (r.estado === "falhou" && !r.incerto) {
    throw r.temporario ? new Falha("O GPT Image 2.6 está ocupado. Tente em alguns segundos.", 503, r.motivo) : new Falha(mensagemRunware(r.motivo), 502, r.motivo);
  }
  // Só depois do envio: uma consulta adiantada diria que a tarefa não existe.
  return controle.acompanhar(id, `runware:${id}`);
}

function mensagemPublica(motivo) {
  if (/nsfw|safety|prohibited|moderat/i.test(motivo)) return "A IA bloqueou este conteúdo. Mude o prompt.";
  if (/api key|invalid key|unauthor|subscri|credit|balance/i.test(motivo)) return "Problema na conta da ModelsLab. Avise o administrador.";
  return "A IA não conseguiu gerar. Tente de novo ou troque o modelo.";
}

async function atualizar(env, controle, job) {
  if (job.estado !== "gerando" || !job.consulta) return job;
  const runware = job.consulta.startsWith("runware:");
  const r = runware ? await postRunware(env, { taskType: "getResponse", taskUUID: job.id }) : interpretar(await postML(env, job.consulta));
  if (r.estado === "gerando" || (r.estado === "falhou" && r.temporario)) return job;
  if (r.estado === "falhou") return controle.falhar(job.id, "geração", r.motivo, (runware ? mensagemRunware : mensagemPublica)(r.motivo));
  return entregar(env, controle, job.id, job.tipo, r.url);
}

// ---------- Estado: tarefas, limites e tentativas de senha ----------
export class Controle extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, pessoa TEXT, tipo TEXT, estado TEXT, consulta TEXT, url TEXT, erro TEXT, criado INTEGER);
      CREATE TABLE IF NOT EXISTS tentativas (ip TEXT PRIMARY KEY, n INTEGER, ate INTEGER);
      CREATE TABLE IF NOT EXISTS falhas (job TEXT, etapa TEXT, quando INTEGER, modelo TEXT, motivo TEXT, segundos INTEGER, PRIMARY KEY (job, etapa));
      CREATE TABLE IF NOT EXISTS historico (dono TEXT, id TEXT, tipo TEXT, url TEXT, prompt TEXT, engine TEXT, criado TEXT, apagado INTEGER DEFAULT 0, PRIMARY KEY (dono, id));
      CREATE TABLE IF NOT EXISTS galeria (id TEXT PRIMARY KEY, usuario TEXT, nome TEXT, texto TEXT, url TEXT, tipo TEXT, criado TEXT, apagado INTEGER DEFAULT 0);`);
    const colunas = this.sql.exec("SELECT * FROM jobs LIMIT 0").columnNames;
    for (const c of ["modelo TEXT", "pedido TEXT", "iniciado INTEGER", "tentativas INTEGER DEFAULT 0"]) {
      if (!colunas.includes(c.split(" ")[0])) this.sql.exec(`ALTER TABLE jobs ADD COLUMN ${c}`);
    }
  }
  bloqueado(ip) {
    const t = this.sql.exec("SELECT n FROM tentativas WHERE ip = ? AND ate > ?", ip, Date.now()).toArray()[0];
    return !!t && t.n >= 10;
  }
  errouSenha(ip) {
    const agora = Date.now();
    this.sql.exec("DELETE FROM tentativas WHERE ate <= ?", agora);
    this.sql.exec("INSERT INTO tentativas VALUES (?, 1, ?) ON CONFLICT(ip) DO UPDATE SET n = n + 1", ip, agora + HORA / 4);
  }
  // Síncrono por dentro: dois pedidos ao mesmo tempo não passam do limite.
  // O site escolhe o id: se a página fechar no meio do envio, ele ainda acha a geração depois.
  reservar(pessoa, tipo, modelo, id) {
    if (this.ler(id)) return { repetido: true };
    const agora = Date.now();
    this.sql.exec("DELETE FROM jobs WHERE criado < ?", agora - 30 * 24 * HORA);
    this.sql.exec("DELETE FROM falhas WHERE quando < ?", agora - 30 * 24 * HORA);
    this.liberarPresas();
    const { usados, limite } = this.usoDoDia(pessoa, tipo);
    if (usados >= limite) return { limite };
    if (this.naFila(tipo) >= FILA_MAX) return { cheio: true };
    this.sql.exec("INSERT INTO jobs (id, pessoa, tipo, estado, criado, modelo) VALUES (?, ?, ?, 'fila', ?, ?)", id, pessoa, tipo, agora, modelo);
    return { id };
  }
  // O GPT Image 2.6 usa outra conta: as vagas e a fila dele não disputam com as da ModelsLab.
  semVaga(tipo) {
    const gpt = tipo === "gpt" ? 1 : 0;
    const vagas = gpt ? numero(this.env.MAX_GPT, 4) : numero(this.env.MAX_SIMULTANEAS, 2);
    return this.sql.exec("SELECT COUNT(*) AS n FROM jobs WHERE estado = 'gerando' AND (tipo = 'gpt') = ?", gpt).one().n >= vagas;
  }
  naFila(tipo, antesDe = Number.MAX_SAFE_INTEGER) {
    return this.sql.exec("SELECT COUNT(*) AS n FROM jobs WHERE estado = 'fila' AND (tipo = 'gpt') = ? AND rowid < ?", tipo === "gpt" ? 1 : 0, antesDe).one().n;
  }
  liberarPresas() {
    const agora = Date.now();
    const presas = this.sql.exec("SELECT id, consulta, estado FROM jobs WHERE (estado = 'gerando' AND (COALESCE(iniciado, criado) < ? OR (consulta IS NULL AND COALESCE(iniciado, criado) < ?))) OR (estado = 'fila' AND (criado < ? OR (pedido IS NULL AND criado < ?)))", agora - HORA / 2, agora - HORA / 12, agora - 3 * HORA, agora - HORA / 12).toArray();
    for (const j of presas) this.falhar(j.id, "tempo", j.estado === "fila" ? "não saiu da fila" : j.consulta ? "não terminou em 30 minutos" : "o envio foi interrompido", "A geração demorou demais.");
  }
  // ---------- Fila ----------
  // Todo pedido passa por aqui e é enviado pelo próprio Controle: fechar o site não interrompe nada.
  async despertar() {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + PASSO);
  }
  async enfileirar(id, pedido) {
    this.sql.exec("UPDATE jobs SET pedido = ? WHERE id = ?", JSON.stringify(pedido), id);
    await this.despertar();
    this.andar();
    return this.ler(id);
  }
  andar() {
    for (const j of this.proximos()) {
      this.ctx.waitUntil(enviar(this.env, this, j.id, j.tipo, JSON.parse(j.pedido)).catch((e) => console.error(JSON.stringify({ evento: "erro na fila", motivo: String(e?.message || e) }))));
    }
  }
  // Provedor ocupado: volta para o começo da fila e tenta de novo, por uns 10 minutos.
  async devolver(id, pedido) {
    const mudou = this.sql.exec("UPDATE jobs SET estado = 'fila', consulta = NULL, iniciado = NULL, pedido = ?, tentativas = tentativas + 1 WHERE id = ? AND estado = 'gerando' AND tentativas < 100 RETURNING id", JSON.stringify(pedido), id).toArray();
    if (!mudou.length) return null;
    await this.despertar();
    return this.ler(id);
  }
  proximos() {
    const saem = [];
    for (const tipo of ["gpt", "imagem"]) {
      while (!this.semVaga(tipo)) {
        const j = this.sql.exec("SELECT * FROM jobs WHERE estado = 'fila' AND pedido IS NOT NULL AND (tipo = 'gpt') = ? ORDER BY rowid LIMIT 1", tipo === "gpt" ? 1 : 0).toArray()[0];
        if (!j) break;
        this.sql.exec("UPDATE jobs SET estado = 'gerando', iniciado = ?, pedido = NULL WHERE id = ?", Date.now(), j.id);
        saem.push(j);
      }
    }
    return saem;
  }
  // A cada passo confere as gerações e chama os próximos, mesmo sem ninguém com o site aberto.
  async alarm() {
    this.liberarPresas();
    const andando = this.sql.exec("SELECT * FROM jobs WHERE estado = 'gerando' AND consulta IS NOT NULL").toArray();
    const conferir = Promise.all(andando.map((j) => atualizar(this.env, this, j).catch((e) => console.error(JSON.stringify({ evento: "erro na fila", motivo: String(e?.message || e) })))));
    this.ctx.waitUntil(conferir);
    this.andar();
    // Um arquivo grande não pode segurar o passo seguinte.
    await Promise.race([conferir, new Promise((ok) => setTimeout(ok, PASSO))]);
    if (this.sql.exec("SELECT 1 FROM jobs WHERE estado IN ('gerando', 'fila') LIMIT 1").toArray().length) await this.ctx.storage.setAlarm(Date.now() + PASSO);
  }
  usoDoDia(pessoa, tipo) {
    const inicioDia = Math.floor((Date.now() - 3 * HORA) / (24 * HORA)) * 24 * HORA + 3 * HORA; // meia-noite de Brasília
    const usados = this.sql.exec("SELECT COUNT(*) AS n FROM jobs WHERE pessoa = ? AND tipo = ? AND estado <> 'falhou' AND criado >= ?", pessoa, tipo, inicioDia).one().n;
    const limite = { video: numero(this.env.VIDEOS_DIA, 80), imagem: numero(this.env.IMAGENS_DIA, 400), gpt: numero(this.env.GPT_DIA, 30) }[tipo] ?? numero(this.env.AUDIOS_DIA, 200);
    return { tipo, usados, limite };
  }
  uso(pessoa) {
    return ["imagem", "gpt", "video", "audio", "texto"].map((tipo) => this.usoDoDia(pessoa, tipo));
  }
  ler(id) {
    const job = this.sql.exec("SELECT rowid AS ordem, * FROM jobs WHERE id = ?", id).toArray()[0] || null;
    return job?.estado === "fila" ? { ...job, posicao: this.naFila(job.tipo, job.ordem) + 1 } : job;
  }
  async acompanhar(id, consulta) {
    this.sql.exec("UPDATE jobs SET consulta = ? WHERE id = ?", consulta, id);
    await this.despertar();
    return this.ler(id);
  }
  async concluir(id, url) {
    this.sql.exec("UPDATE jobs SET estado = 'pronto', url = ? WHERE id = ? AND estado = 'gerando'", url, id);
    this.andar(); // a vaga abriu: chama o próximo
    return this.ler(id);
  }
  // O código no fim da mensagem liga o que a pessoa viu ao registro.
  falhar(id, etapa, motivo, mensagem) {
    if (["gerando", "fila"].includes(this.ler(id)?.estado)) {
      this.sql.exec("UPDATE jobs SET estado = 'falhou', erro = ? WHERE id = ?", `${mensagem} (código ${id.slice(0, 8)})`, id);
      this.registrar(id, etapa, motivo);
      this.andar();
    }
    return this.ler(id);
  }
  // Não guarda prompt, senha nem chave. Repetições da mesma etapa contam uma vez.
  registrar(id, etapa, motivo) {
    const job = this.ler(id);
    let texto = String(motivo || "sem detalhes");
    for (const chave of [this.env.MODELSLAB_API_KEY, this.env.RUNWARE_API_KEY]) if (chave) texto = texto.replaceAll(chave, "***");
    const f = { codigo: id.slice(0, 8), etapa, modelo: job?.modelo || null, motivo: texto.slice(0, 500), segundos: Math.round((Date.now() - (job?.criado || Date.now())) / 1000) };
    const novo = this.sql.exec("INSERT OR IGNORE INTO falhas (job, etapa, quando, modelo, motivo, segundos) VALUES (?, ?, ?, ?, ?, ?) RETURNING job", id, etapa, Date.now(), f.modelo, f.motivo, f.segundos).toArray();
    if (novo.length) console.error(JSON.stringify({ evento: "falha", ...f }));
  }
  // Recebe o que é novo e o que foi apagado em um computador e devolve a lista completa.
  // O apagado fica marcado, para outro computador não trazer o item de volta.
  sincronizar(dono, itens, apagados) {
    for (const i of itens) {
      this.sql.exec("INSERT OR IGNORE INTO historico (dono, id, tipo, url, prompt, engine, criado) VALUES (?, ?, ?, ?, ?, ?, ?)", dono, i.id, i.type, i.url, i.prompt, i.engine, i.createdAt);
    }
    for (const id of apagados) {
      this.sql.exec("INSERT INTO historico (dono, id, apagado) VALUES (?, ?, 1) ON CONFLICT(dono, id) DO UPDATE SET apagado = 1, url = NULL, prompt = NULL", dono, id);
    }
    return this.sql.exec(`SELECT id, tipo AS type, url, prompt, engine, criado AS createdAt FROM
      (SELECT *, ROW_NUMBER() OVER (PARTITION BY tipo ORDER BY criado DESC) AS n FROM historico WHERE dono = ? AND apagado = 0)
      WHERE n <= 200 ORDER BY criado DESC`, dono).toArray();
  }
  // Galeria da equipe: todos veem tudo. O apagado fica marcado, como no histórico.
  galeria(itens, apagados) {
    for (const i of itens) {
      this.sql.exec("INSERT OR IGNORE INTO galeria (id, usuario, nome, texto, url, tipo, criado) VALUES (?, ?, ?, ?, ?, ?, ?)", i.id, i.userId, i.fullName, i.content, i.mediaUrl, i.mediaType, i.createdAt);
    }
    for (const id of apagados) this.sql.exec("UPDATE galeria SET apagado = 1, url = NULL, texto = NULL WHERE id = ?", id);
    return this.sql.exec("SELECT id, usuario AS userId, nome AS fullName, texto AS content, url AS mediaUrl, tipo AS mediaType, criado AS createdAt FROM galeria WHERE apagado = 0 ORDER BY criado DESC LIMIT 100").toArray();
  }
  falhas() {
    return this.sql.exec("SELECT substr(job, 1, 8) AS codigo, etapa, quando, modelo, motivo, segundos FROM falhas ORDER BY quando DESC LIMIT 100").toArray();
  }
}

// ---------- Senha ----------
const hash = async (t) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));

async function autenticar(request, env, controle) {
  const senha = (env.TEAM_PASSWORD || "").trim();
  if (!senha || !env.MODELSLAB_API_KEY) throw new Falha("A UNIC AI ainda não foi configurada.", 503);
  if (senha.length < 8) throw new Falha("A senha da equipe precisa ter 8 caracteres ou mais. Avise o administrador.", 503);
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (await controle.bloqueado(ip)) throw new Falha("Muitas tentativas. Espere 15 minutos.", 429);
  // O site manda a senha codificada (cabeçalho HTTP não aceita acento).
  let senhaEnviada = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  try {
    senhaEnviada = decodeURIComponent(senhaEnviada);
  } catch {
    /* usa como veio */
  }
  const enviada = await hash(senhaEnviada);
  if (!crypto.subtle.timingSafeEqual(enviada, await hash(senha))) {
    await controle.errouSenha(ip);
    throw new Falha("Senha incorreta.", 401);
  }
  return "equipe";
}

// ---------- Arquivos enviados (a ModelsLab precisa de uma URL). O R2 apaga tudo em 1 dia. ----------
async function prepararRef(valor, env, origem) {
  if (typeof valor !== "string") throw new Falha("Imagem de referência inválida.");
  if (/^https:\/\//.test(valor)) return valor;
  const m = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(valor);
  if (!m) throw new Falha("Use imagens PNG, JPG ou WEBP como referência.");
  const b64 = valor.slice(m[0].length);
  if (b64.length * 0.75 > REF_MAX) throw new Falha("Imagem de referência acima de 8 MB.");
  let bytes;
  try {
    bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    throw new Falha("Imagem de referência inválida.");
  }
  const chave = `${crypto.randomUUID()}.${m[1].split("/")[1].replace("jpeg", "jpg")}`;
  await env.ARQUIVOS.put(chave, bytes, { httpMetadata: { contentType: m[1] } });
  return `${origem}/ref/${chave}`;
}

async function receberArquivo(request, env, origem) {
  const tipo = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  const familia = /^(audio|video)\/[\w.+-]+$/.exec(tipo)?.[1];
  if (!familia) throw new Falha("Envie um arquivo de áudio ou vídeo.");
  const tamanho = Number(request.headers.get("Content-Length") || 0);
  if (!tamanho || !request.body) throw new Falha("Arquivo vazio.");
  if (tamanho > ARQUIVO_MAX) throw new Falha("O arquivo pode ter até 95 MB.", 413);
  const chave = `${crypto.randomUUID()}.${familia}`;
  await env.ARQUIVOS.put(chave, request.body, { httpMetadata: { contentType: tipo } });
  return { arquivo: `${origem}/ref/${chave}` };
}

async function servirArquivo(request, balde, chave, extras = {}) {
  const obj = await balde.get(chave, request.headers.has("Range") ? { range: request.headers } : {});
  if (!obj) return null;
  const headers = new Headers({ ...extras, "Content-Type": obj.httpMetadata?.contentType || "application/octet-stream", "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes" });
  const parcial = request.headers.has("Range") && obj.range;
  const inicio = parcial ? (obj.range.offset ?? obj.size - obj.range.suffix) : 0;
  const tamanho = parcial ? (obj.range.length ?? obj.size - inicio) : obj.size;
  headers.set("Content-Length", String(tamanho));
  if (parcial) headers.set("Content-Range", `bytes ${inicio}-${inicio + tamanho - 1}/${obj.size}`);
  return new Response(request.method === "HEAD" ? null : obj.body, { status: parcial ? 206 : 200, headers });
}

// ---------- Resultados: os links da ModelsLab expiram, então o arquivo original vai para o R2 ----------
async function guardar(env, id, n, tipo, url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(120e3) });
  if (!r.ok || !r.body) throw new Error(`o resultado não abriu (HTTP ${r.status})`);
  const mime = (r.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  const padrao = { video: "video/mp4", audio: "audio/mpeg", texto: "text/plain; charset=utf-8" }[tipo] || "image/png";
  const contentType = tipo !== "texto" && /^(image\/(png|jpeg|webp)|video\/[\w.+-]+|audio\/[\w.+-]+)$/.test(mime) ? mime : padrao;
  const tamanho = Number(r.headers.get("Content-Length") || 0);
  // Com tamanho conhecido grava em fluxo, sem carregar o vídeo na memória.
  const corpo = tamanho ? r.body.pipeThrough(new FixedLengthStream(tamanho)) : await r.arrayBuffer();
  await env.MIDIAS.put(`${id}/${n}`, corpo, { httpMetadata: { contentType } });
}

// Só entrega depois de guardar. Se a cópia falhar, /media tenta de novo ao abrir.
async function entregar(env, controle, id, tipo, url) {
  if (url.startsWith("texto:")) {
    await env.MIDIAS.put(`${id}/0`, url.slice(6), { httpMetadata: { contentType: "text/plain; charset=utf-8" } });
  } else {
    await Promise.all(url.split("\n").map(async (u, n) => {
      try {
        await guardar(env, id, n, tipo, u);
      } catch (e) {
        await controle.registrar(id, "arquivo", `não foi guardado no R2: ${e?.message || e}`);
      }
    }));
  }
  return controle.concluir(id, url);
}

const rotulo = (url) =>
  /instrumental|no.?vocals?|accompan|background|music/i.test(url) ? "Instrumental" : /vocal|voice/i.test(url) ? "Voz" : null;

function paraSite(job, origem) {
  // Para o site, quem está na fila também está "gerando"; "fila" diz a posição.
  const base = { id: job.id, estado: job.estado === "fila" ? "gerando" : job.estado, ...(job.posicao ? { fila: job.posicao } : {}), ...(job.erro ? { error: job.erro } : {}) };
  if (job.estado !== "pronto") return base;
  const itens = job.url.startsWith("texto:") ? [""] : job.url.split("\n");
  const arquivos = itens.map((u, i) => ({ url: `${origem}/media/${job.id}${i ? `/${i}` : ""}`, nome: rotulo(u.split("/").pop()) }));
  return { ...base, url: arquivos[0].url, arquivos };
}

async function gerar(request, env, controle, pessoa, origem) {
  if (Number(request.headers.get("Content-Length") || 0) > CORPO_MAX) throw new Falha("Pedido grande demais.", 413);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") throw new Falha("Requisição inválida.");
  if (typeof b.modelo !== "string" || !Object.hasOwn(MODELOS, b.modelo)) throw new Falha("Modelo não permitido.");
  const prompt = String(b.prompt || "").trim().slice(0, 4000);
  const modelo = MODELOS[b.modelo];
  if (!prompt && !modelo.semPrompt) throw new Falha("Prompt obrigatório.");
  const entradas = Array.isArray(b.referencias) ? b.referencias.filter(Boolean) : [];
  if (entradas.length > 4) throw new Falha("Use até 4 imagens de referência neste modelo.");
  const dados = {
    prompt,
    proporcao: PROPORCOES.includes(b.proporcao) ? b.proporcao : "16:9",
    aspecto: numero(b.aspecto, 16 / 9) || 16 / 9, // largura ÷ altura do esboço
    esforco: b.esforco === "alto" ? "high" : "medium", // só o GPT Image 2.6 usa
    duracao: b.duracao,
    primeiroQuadro: b.primeiroQuadro === true,
    idioma: b.idioma,
    cenario: String(b.cenario || ""),
    arquivo: typeof b.arquivo === "string" && b.arquivo.startsWith(`${origem}/ref/`) ? b.arquivo : null, // só o que foi enviado aqui
  };
  modelo.montar(b.modelo, dados, entradas); // valida antes de ocupar vaga
  const { tipo } = modelo;
  if (tipo === "gpt" && !env.RUNWARE_API_KEY) throw new Falha("O GPT Image 2.6 ainda não foi ligado: falta a chave da Runware. Avise o administrador.", 503);

  const vaga = await controle.reservar(pessoa, tipo, b.modelo, UUID.test(b.id) ? b.id : crypto.randomUUID());
  if (vaga.repetido) throw new Falha("Esta geração já foi enviada.", 409);
  if (vaga.limite !== undefined) throw new Falha(`A equipe chegou ao limite de ${vaga.limite} ${{ video: "vídeos", imagem: "imagens", gpt: "imagens do GPT Image 2.6", audio: "áudios", texto: "transcrições" }[tipo]} por dia.`, 429);
  if (vaga.cheio) throw new Falha("A fila da equipe está cheia. Espere alguma geração terminar.", 429);

  let pedido;
  try {
    const refs = await Promise.all(entradas.map((r) => prepararRef(r, env, origem)));
    pedido = modelo.montar(b.modelo, dados, refs);
  } catch (e) {
    throw await falhou(controle, vaga.id, e);
  }
  return paraSite(await controle.enfileirar(vaga.id, pedido), origem);
}

async function falhou(controle, id, e) {
  const conhecida = e instanceof Falha;
  const job = await controle.falhar(id, "envio", conhecida ? e.motivo || e.message : `erro interno: ${e?.message}`, conhecida ? e.message : "Falha na geração. Tente de novo.");
  return new Falha(job?.erro || "Falha na geração.", conhecida ? e.status : 500);
}

// Manda ao provedor o pedido que saiu da fila.
async function enviar(env, controle, id, tipo, pedido) {
  try {
    if (pedido.runware) return await enviarRunware(env, controle, id, pedido.runware);
    const resposta = await postML(env, baseML(env) + pedido.rota, pedido.corpo);
    const r = interpretar(resposta);
    if (r.estado === "pronto") return await entregar(env, controle, id, tipo, r.url);
    if (r.estado === "falhou") {
      throw r.temporario ? new Falha("A ModelsLab está ocupada. Tente em alguns segundos.", 503, r.motivo) : new Falha(mensagemPublica(r.motivo), 502, r.motivo);
    }
    const consulta = urlConsulta(env, resposta, pedido.rota);
    if (!consulta) throw new Falha("A ModelsLab não devolveu o acompanhamento. Tente de novo.", 502, `resposta sem id nem fetch_result (status: ${resposta.status})`);
    return await controle.acompanhar(id, consulta);
  } catch (e) {
    const devolvido = e instanceof Falha && e.status === 503 ? await controle.devolver(id, pedido) : null;
    if (devolvido) return devolvido;
    await falhou(controle, id, e);
  }
}

// Histórico por e-mail. A senha da equipe é a proteção: os e-mails do site não são verificados.
async function historico(request, controle, origem) {
  if (Number(request.headers.get("Content-Length") || 0) > 1024 * 1024) throw new Falha("Pedido grande demais.", 413);
  const b = await request.json().catch(() => null);
  const email = String(b?.email || "").trim().toLowerCase();
  if (!email.includes("@") || email.length > 200) throw new Falha("E-mail inválido.");
  const texto = (v, max) => String(v || "").slice(0, max);
  // Só arquivos guardados aqui: os outros links expiram.
  const itens = (Array.isArray(b.itens) ? b.itens : [])
    .slice(0, 200)
    .filter((i) => UUID.test(i?.id) && TIPOS_HISTORICO.includes(i.type) && String(i.url).startsWith(`${origem}/media/`) && !Number.isNaN(Date.parse(i.createdAt)))
    .map((i) => ({ id: i.id, type: i.type, url: texto(i.url, 300), prompt: texto(i.prompt, 500), engine: texto(i.engine, 80), createdAt: new Date(i.createdAt).toISOString() }));
  const apagados = (Array.isArray(b.apagados) ? b.apagados : []).filter((id) => UUID.test(id)).slice(0, 2000);
  // O e-mail não fica guardado, só o hash dele.
  const dono = [...(await hash(email))].map((x) => x.toString(16).padStart(2, "0")).join("");
  return { itens: await controle.sincronizar(dono, itens, apagados) };
}

async function galeria(request, controle, origem) {
  if (Number(request.headers.get("Content-Length") || 0) > 1024 * 1024) throw new Falha("Pedido grande demais.", 413);
  const b = await request.json().catch(() => null);
  const texto = (v, max) => String(v || "").slice(0, max);
  const itens = (Array.isArray(b?.itens) ? b.itens : [])
    .slice(0, 100)
    .filter((i) => UUID.test(i?.id) && String(i.mediaUrl).startsWith(`${origem}/media/`) && !Number.isNaN(Date.parse(i.createdAt)))
    .map((i) => ({ id: i.id, userId: texto(i.userId, 80), fullName: texto(i.fullName, 80), content: texto(i.content, 500), mediaUrl: texto(i.mediaUrl, 300), mediaType: i.mediaType === "video" ? "video" : "image", createdAt: new Date(i.createdAt).toISOString() }));
  const apagados = (Array.isArray(b?.apagados) ? b.apagados : []).filter((id) => UUID.test(id)).slice(0, 1000);
  return { itens: await controle.galeria(itens, apagados) };
}

// Entrega o arquivo guardado, com CORS, para o site conseguir salvar e baixar.
async function midia(request, env, controle, caminho) {
  const [, id, n = "0"] = /^([\w-]+)(?:\/(\d+))?$/.exec(caminho) || [];
  if (!id) return new Response("404", { status: 404, headers: CORS });
  const cache = { ...CORS, "Cache-Control": "public, max-age=31536000, immutable" };
  const pronto = await servirArquivo(request, env.MIDIAS, `${id}/${n}`, cache);
  if (pronto) return pronto;
  const job = await controle.ler(id);
  if (job?.url?.startsWith("texto:")) {
    return new Response(job.url.slice(6), { headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" } });
  }
  const url = job?.url?.split("\n")[Number(n)];
  if (!url) return new Response("404", { status: 404, headers: CORS });
  try {
    await guardar(env, id, Number(n), job.tipo, url);
  } catch (e) {
    await controle.registrar(id, "arquivo", `não foi guardado no R2: ${e?.message || e}`);
    return new Response("O arquivo não abriu.", { status: 502, headers: { ...CORS, "Cache-Control": "no-store" } });
  }
  return servirArquivo(request, env.MIDIAS, `${id}/${n}`, cache);
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const { pathname, origin } = new URL(request.url);
    const leitura = request.method === "GET" || request.method === "HEAD";
    const controle = env.CONTROLE.get(env.CONTROLE.idFromName("equipe"));
    try {
      if (pathname === "/" && leitura) return json({ ok: true, service: "UNIC AI" });
      if (pathname.startsWith("/media/") && leitura) return await midia(request, env, controle, pathname.slice(7));
      if (pathname.startsWith("/ref/") && leitura) return (await servirArquivo(request, env.ARQUIVOS, pathname.slice(5))) || new Response("404", { status: 404 });
      if (pathname === "/entrar" && request.method === "POST") return json({ nome: await autenticar(request, env, controle) });
      if (pathname === "/enviar" && request.method === "POST") {
        await autenticar(request, env, controle);
        return json(await receberArquivo(request, env, origin));
      }
      if (pathname === "/gerar" && request.method === "POST") {
        const pessoa = await autenticar(request, env, controle);
        return json(await gerar(request, env, controle, pessoa, origin));
      }
      if (pathname === "/historico" && request.method === "POST") {
        await autenticar(request, env, controle);
        return json(await historico(request, controle, origin));
      }
      if (pathname === "/galeria" && request.method === "POST") {
        await autenticar(request, env, controle);
        return json(await galeria(request, controle, origin));
      }
      if (pathname === "/uso" && request.method === "GET") {
        return json({ uso: await controle.uso(await autenticar(request, env, controle)) });
      }
      if (pathname === "/falhas" && request.method === "GET") {
        await autenticar(request, env, controle);
        return json({ falhas: await controle.falhas() });
      }
      if (pathname.startsWith("/tarefa/") && request.method === "GET") {
        const pessoa = await autenticar(request, env, controle);
        const job = await controle.ler(pathname.slice(8));
        if (!job || job.pessoa !== pessoa) throw new Falha("Geração não encontrada.", 404);
        return json(paraSite(await atualizar(env, controle, job), origin));
      }
      return json({ error: "Não encontrado." }, 404);
    } catch (e) {
      if (e instanceof Falha) return json({ error: e.message }, e.status);
      console.error(JSON.stringify({ evento: "erro interno", rota: pathname.split("/")[1], motivo: String(e?.message || e), pilha: e?.stack }));
      return json({ error: "Erro interno. Tente de novo." }, 500);
    }
  },
};
