// UNIC AI — recebe pedidos do site, confere a senha e chama a ModelsLab.
// A chave (MODELSLAB_API_KEY) e a senha única da equipe (TEAM_PASSWORD) são segredos do Worker.
import { DurableObject } from "cloudflare:workers";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Range",
  "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
};
const json = (obj, status = 200) => Response.json(obj, { status, headers: { ...CORS, "Cache-Control": "no-store" } });

// Lista fechada: o que não está aqui não é gerado.
const MODELOS = {
  "flux-3-klein": { tipo: "imagem", familia: "flux" },
  "flux-2-dev": { tipo: "imagem", familia: "flux" },
  "flux-klein": { tipo: "imagem", familia: "flux" },
  "z-image-turbo": { tipo: "imagem", familia: "flux" },
  "qwen-edit-2.1": { tipo: "imagem", familia: "qwen" },
  "ltx-2.3": { tipo: "video" },
  "wan2.2": { tipo: "video" },
};
const PROPORCOES = ["1:1", "16:9", "9:16", "4:3", "3:4"];
const REF_MAX = 8 * 1024 * 1024;
const CORPO_MAX = 45 * 1024 * 1024;
const HORA = 3600e3;

const numero = (v, padrao) => (Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : padrao);
const limitar = (v, min, max) => Math.max(min, Math.min(max, Math.round(numero(v, min))));

class Falha extends Error {
  constructor(mensagem, status = 400) {
    super(mensagem);
    this.status = status;
  }
}

function dimensoes(proporcao) {
  const [w, h] = proporcao.split(":").map(Number);
  const r = w / h;
  const menor = (x) => Math.max(512, Math.round(x / 16) * 16);
  return r >= 1 ? { width: 1024, height: menor(1024 / r) } : { width: menor(1024 * r), height: 1024 };
}

// Mesmas rotas e parâmetros já usados com sucesso nos outros apps.
function montarPedido(modelo, { prompt, proporcao, duracao }, refs) {
  const m = MODELOS[modelo];
  const corpo = { model_id: modelo, prompt };
  if (m.tipo === "imagem") {
    Object.assign(corpo, m.familia === "qwen" ? { num_inference_steps: 30 } : { samples: 1, enhance_prompt: false });
    if (refs.length) {
      corpo.init_image = refs;
      if (m.familia === "flux") Object.assign(corpo, { strength: 0.8 }, dimensoes(proporcao));
      return { rota: "images/img2img", corpo };
    }
    return { rota: "images/text2img", corpo: Object.assign(corpo, dimensoes(proporcao)) };
  }
  if (modelo === "wan2.2") {
    if (!refs.length) throw new Falha("O Wan 2.2 anima uma foto: adicione a imagem de referência.");
    return {
      rota: "video/img2video_ultra",
      corpo: {
        ...corpo,
        init_image: refs[0],
        resolution: "480",
        output_type: "mp4",
        fps: 16,
        num_frames: Math.max(82, Math.min(122, limitar(duracao, 5, 7) * 16 + 1)),
        negative_prompt: "blurry, low quality, distorted, deformed, extra limbs, bad anatomy, glitch, flicker, watermark, text, logo",
      },
    };
  }
  if (refs.length) throw new Falha("O LTX 2.3 gera só a partir de texto. Para animar uma foto, use o Wan 2.2.");
  return {
    rota: "video/text2video_ultra",
    corpo: { ...corpo, resolution: ["16:9", "9:16", "1:1"].includes(proporcao) ? proporcao : "16:9", duration: limitar(duracao, 5, 12) },
  };
}

// ---------- ModelsLab ----------
const baseML = (env) => env.MODELSLAB_API || "https://modelslab.com/api/v6/";

async function postML(env, url, corpo = {}) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...corpo, key: env.MODELSLAB_API_KEY }),
  }).catch(() => null);
  if (!r) return { status: "error", temporario: true };
  const j = await r.json().catch(() => ({ status: "error", temporario: r.status >= 500, message: `HTTP ${r.status}` }));
  if (r.status === 429 || j.code === "rate_limited" || /rate.?limit|too many|concurren/i.test(String(j.message || ""))) {
    return { ...j, status: "error", temporario: true };
  }
  return r.ok || j.status === "error" ? j : { status: "error", message: `HTTP ${r.status}`, temporario: r.status >= 500 };
}

// A chave vai no corpo da consulta, então só consultamos a própria ModelsLab.
function urlConsulta(env, dados, tipo) {
  try {
    const u = new URL(dados.fetch_result);
    const oficial = u.protocol === "https:" && !u.port && (u.hostname === "modelslab.com" || u.hostname.endsWith(".modelslab.com"));
    if (oficial || u.origin === new URL(baseML(env)).origin) return u.toString();
  } catch {
    /* tenta pelo id */
  }
  return /^\d+$/.test(String(dados.id ?? "")) ? `${baseML(env)}${tipo === "video" ? "video" : "images"}/fetch/${dados.id}` : null;
}

function interpretar(dados) {
  const status = String(dados.status || "").toLowerCase();
  if (status === "success") {
    const url = [dados.output, dados.proxy_links, dados.future_links].flat().find((u) => typeof u === "string" && /^https?:\/\//.test(u));
    if (url) return { estado: "pronto", url };
  }
  if (status === "error" || status === "failed") {
    const bruto = dados.message || dados.messege || dados.error || "sem detalhes";
    const motivo = (typeof bruto === "string" ? bruto : JSON.stringify(bruto)).slice(0, 300);
    return { estado: "falhou", motivo, temporario: !!dados.temporario || /try again|server (is )?busy|overloaded|temporar/i.test(motivo) };
  }
  return { estado: "gerando" };
}

function mensagemPublica(motivo) {
  if (/nsfw|safety|prohibited|moderat/i.test(motivo)) return "A IA bloqueou este conteúdo. Mude o prompt.";
  if (/api key|invalid key|unauthor|subscri|credit|balance/i.test(motivo)) return "Problema na conta da ModelsLab. Avise o administrador.";
  return "A IA não conseguiu gerar. Tente de novo ou troque o modelo.";
}

async function atualizar(env, controle, job) {
  if (job.estado !== "gerando" || !job.consulta) return job;
  const r = interpretar(await postML(env, job.consulta));
  if (r.estado === "gerando" || (r.estado === "falhou" && r.temporario)) return job;
  if (r.estado === "falhou") console.error("ModelsLab:", r.motivo);
  return controle.concluir(job.id, r.estado, r.url || null, r.motivo ? mensagemPublica(r.motivo) : null);
}

// ---------- Estado: tarefas, limites e tentativas de senha ----------
export class Controle extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, pessoa TEXT, tipo TEXT, estado TEXT, consulta TEXT, url TEXT, erro TEXT, criado INTEGER);
      CREATE TABLE IF NOT EXISTS tentativas (ip TEXT PRIMARY KEY, n INTEGER, ate INTEGER);`);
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
  reservar(pessoa, tipo) {
    const agora = Date.now();
    this.sql.exec("DELETE FROM jobs WHERE criado < ?", agora - 30 * 24 * HORA);
    this.sql.exec(
      "UPDATE jobs SET estado = 'falhou', erro = 'A geração demorou demais.' WHERE estado = 'gerando' AND (criado < ? OR (consulta IS NULL AND criado < ?))",
      agora - HORA / 2, agora - HORA / 12,
    );
    const inicioDia = Math.floor((agora - 3 * HORA) / (24 * HORA)) * 24 * HORA + 3 * HORA; // meia-noite de Brasília
    const usados = this.sql.exec("SELECT COUNT(*) AS n FROM jobs WHERE pessoa = ? AND tipo = ? AND estado <> 'falhou' AND criado >= ?", pessoa, tipo, inicioDia).one().n;
    const limite = tipo === "video" ? numero(this.env.VIDEOS_DIA, 20) : numero(this.env.IMAGENS_DIA, 100);
    if (usados >= limite) return { limite };
    if (this.sql.exec("SELECT COUNT(*) AS n FROM jobs WHERE estado = 'gerando'").one().n >= numero(this.env.MAX_SIMULTANEAS, 2)) return { cheio: true };
    const id = crypto.randomUUID();
    this.sql.exec("INSERT INTO jobs VALUES (?, ?, ?, 'gerando', NULL, NULL, NULL, ?)", id, pessoa, tipo, agora);
    return { id };
  }
  emAndamento() {
    return this.sql.exec("SELECT * FROM jobs WHERE estado = 'gerando'").toArray();
  }
  ler(id) {
    return this.sql.exec("SELECT * FROM jobs WHERE id = ?", id).toArray()[0] || null;
  }
  acompanhar(id, consulta) {
    this.sql.exec("UPDATE jobs SET consulta = ? WHERE id = ?", consulta, id);
    return this.ler(id);
  }
  concluir(id, estado, url, erro) {
    this.sql.exec("UPDATE jobs SET estado = ?, url = ?, erro = ? WHERE id = ?", estado, url, erro, id);
    return this.ler(id);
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

// ---------- Imagens de referência (a ModelsLab precisa de uma URL) ----------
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
  await env.REFS.put(chave, bytes, { expirationTtl: 7200, metadata: { mime: m[1] } });
  return `${origem}/ref/${chave}`;
}

const paraSite = (job, origem) => ({
  id: job.id,
  estado: job.estado,
  ...(job.estado === "pronto" ? { url: `${origem}/media/${job.id}` } : {}),
  ...(job.erro ? { error: job.erro } : {}),
});

async function gerar(request, env, controle, pessoa, origem) {
  if (Number(request.headers.get("Content-Length") || 0) > CORPO_MAX) throw new Falha("Pedido grande demais.", 413);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") throw new Falha("Requisição inválida.");
  if (typeof b.modelo !== "string" || !Object.hasOwn(MODELOS, b.modelo)) throw new Falha("Modelo não permitido.");
  const prompt = String(b.prompt || "").trim().slice(0, 4000);
  if (!prompt) throw new Falha("Prompt obrigatório.");
  const entradas = Array.isArray(b.referencias) ? b.referencias.filter(Boolean) : [];
  if (entradas.length > 4) throw new Falha("Use até 4 imagens de referência neste modelo.");
  const dados = { prompt, proporcao: PROPORCOES.includes(b.proporcao) ? b.proporcao : "16:9", duracao: b.duracao };
  montarPedido(b.modelo, dados, entradas); // valida antes de ocupar vaga
  const { tipo } = MODELOS[b.modelo];

  let vaga = await controle.reservar(pessoa, tipo);
  if (vaga.cheio) {
    // Libera vagas de quem fechou a página antes de a geração terminar.
    await Promise.all((await controle.emAndamento()).map((j) => atualizar(env, controle, j)));
    vaga = await controle.reservar(pessoa, tipo);
  }
  if (vaga.limite !== undefined) throw new Falha(`A equipe chegou ao limite de ${vaga.limite} ${tipo === "video" ? "vídeos" : "imagens"} por dia.`, 429);
  if (vaga.cheio) throw new Falha("A equipe já está gerando no máximo agora. Tente em alguns segundos.", 429);

  try {
    const refs = await Promise.all(entradas.map((r) => prepararRef(r, env, origem)));
    const { rota, corpo } = montarPedido(b.modelo, dados, refs);
    const resposta = await postML(env, baseML(env) + rota, corpo);
    const r = interpretar(resposta);
    if (r.estado === "pronto") return paraSite(await controle.concluir(vaga.id, "pronto", r.url, null), origem);
    if (r.estado === "falhou") {
      console.error("ModelsLab:", r.motivo);
      throw r.temporario ? new Falha("A ModelsLab está ocupada. Tente em alguns segundos.", 503) : new Falha(mensagemPublica(r.motivo), 502);
    }
    const consulta = urlConsulta(env, resposta, tipo);
    if (!consulta) throw new Falha("A ModelsLab não devolveu o acompanhamento. Tente de novo.", 502);
    return paraSite(await controle.acompanhar(vaga.id, consulta), origem);
  } catch (e) {
    await controle.concluir(vaga.id, "falhou", null, e instanceof Falha ? e.message : "Falha na geração.");
    throw e;
  }
}

// Repassa o arquivo com CORS, para o site conseguir salvar e baixar.
async function midia(request, controle, id) {
  const job = await controle.ler(id);
  if (!job || !job.url) return new Response("404", { status: 404, headers: CORS });
  const range = request.headers.get("Range");
  const r = await fetch(job.url, { method: request.method, headers: range ? { Range: range } : {} });
  const headers = new Headers(CORS);
  for (const h of ["Content-Length", "Content-Range", "Accept-Ranges"]) if (r.headers.get(h)) headers.set(h, r.headers.get(h));
  const mime = r.headers.get("Content-Type") || "";
  headers.set("Content-Type", /^(image\/(png|jpeg|webp)|video\/)/.test(mime) ? mime : job.tipo === "video" ? "video/mp4" : "image/png");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(r.body, { status: r.status, headers });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const { pathname, origin } = new URL(request.url);
    const leitura = request.method === "GET" || request.method === "HEAD";
    const controle = env.CONTROLE.get(env.CONTROLE.idFromName("equipe"));
    try {
      if (pathname === "/" && leitura) return json({ ok: true, service: "UNIC AI" });
      if (pathname.startsWith("/media/") && leitura) return await midia(request, controle, pathname.slice(7));
      if (pathname.startsWith("/ref/") && leitura) {
        const { value, metadata } = await env.REFS.getWithMetadata(pathname.slice(5), "arrayBuffer");
        return value
          ? new Response(value, { headers: { "Content-Type": metadata.mime, "X-Content-Type-Options": "nosniff" } })
          : new Response("404", { status: 404 });
      }
      if (pathname === "/entrar" && request.method === "POST") return json({ nome: await autenticar(request, env, controle) });
      if (pathname === "/gerar" && request.method === "POST") {
        const pessoa = await autenticar(request, env, controle);
        return json(await gerar(request, env, controle, pessoa, origin));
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
      console.error(e);
      return json({ error: "Erro interno. Tente de novo." }, 500);
    }
  },
};
