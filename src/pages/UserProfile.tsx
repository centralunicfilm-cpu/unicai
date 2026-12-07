import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { User, Mail, Lock, Camera, Save, ArrowLeft, Loader2, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "react-router-dom";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

// Foto quadrada e pequena, para caber no navegador.
async function toAvatar(file: File): Promise<string> {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
    return canvas.toDataURL("image/jpeg", 0.85);
}

export default function UserProfile() {
    const { profile, user, updateProfileName, updateAvatar, changePassword } = useAuth();
    const [fullName, setFullName] = useState("");
    const [loading, setLoading] = useState(false);
    const [uploading, setUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [passwordModalOpen, setPasswordModalOpen] = useState(false);
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [passwordLoading, setPasswordLoading] = useState(false);
    const [showCurrentPass, setShowCurrentPass] = useState(false);
    const [showNewPass, setShowNewPass] = useState(false);
    const [showConfirmPass, setShowConfirmPass] = useState(false);

    useEffect(() => {
        if (profile?.full_name) {
            setFullName(profile.full_name);
        } else if (user?.email) {
            setFullName(user.email.split("@")[0]);
        }
    }, [profile?.full_name, user?.email]);

    const handleUpdateProfile = async (e: FormEvent) => {
        e.preventDefault();
        if (!user) return;

        const normalizedName = fullName.trim();
        if (!normalizedName) {
            toast.error("Informe seu nome antes de salvar.");
            return;
        }

        setLoading(true);
        const error = await updateProfileName(normalizedName);
        if (error) toast.error(error);
        else toast.success("Nome atualizado com sucesso!");
        setLoading(false);
    };

    const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file || !user) return;

        if (!file.type.startsWith("image/")) {
            toast.error("Apenas imagens são permitidas");
            return;
        }

        setUploading(true);
        try {
            const error = updateAvatar(await toAvatar(file));
            if (error) toast.error(error);
            else toast.success("Foto de perfil atualizada!");
        } catch {
            toast.error("Não foi possível abrir esta imagem.");
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    const handleChangePassword = async (e: FormEvent) => {
        e.preventDefault();
        if (!user?.email) return;

        if (!currentPassword) {
            toast.error("Digite sua senha atual.");
            return;
        }

        if (newPassword.length < 8) {
            toast.error("A nova senha deve ter pelo menos 8 caracteres.");
            return;
        }

        if (newPassword !== confirmPassword) {
            toast.error("As senhas não coincidem.");
            return;
        }

        setPasswordLoading(true);
        const error = await changePassword(currentPassword, newPassword);
        setPasswordLoading(false);
        if (error) {
            toast.error(error);
            return;
        }
        toast.success("Senha alterada com sucesso!");
        setPasswordModalOpen(false);
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
    };

    const avatarUrl = profile?.avatar_url || "";

    return (
        <div className="container mx-auto px-6 py-12 space-y-12">
            <div className="flex items-center gap-4">
                <Link to="/" className="p-2 rounded-full bg-white/5 hover:bg-white/10 transition-colors">
                    <ArrowLeft className="w-5 h-5 text-white/40" />
                </Link>
                <div>
                    <h1 className="text-3xl font-bold text-white tracking-widest uppercase italic">Meu Perfil</h1>
                    <p className="text-white/40 text-sm italic">Gerencie suas informações pessoais.</p>
                </div>
            </div>

            <div className="max-w-lg mx-auto space-y-6">
                <div className="bg-white/5 backdrop-blur-3xl border border-white/10 rounded-[40px] p-8 space-y-8">
                    <div className="relative w-32 h-32 mx-auto">
                        <div className="w-full h-full rounded-full bg-orange/10 border-4 border-orange/20 flex items-center justify-center text-4xl font-bold text-orange uppercase overflow-hidden">
                            {uploading ? (
                                <Loader2 className="w-8 h-8 animate-spin text-orange" />
                            ) : avatarUrl ? (
                                <img src={avatarUrl} className="w-full h-full object-cover" alt="Avatar do usuário" loading="lazy" />
                            ) : (
                                profile?.full_name?.[0] || user?.email?.[0] || "U"
                            )}
                        </div>
                        <button
                            onClick={() => fileInputRef.current?.click()}
                            disabled={uploading}
                            className="absolute bottom-0 right-0 p-2 bg-orange rounded-full text-white shadow-lg shadow-orange/20 hover:scale-110 transition-transform disabled:opacity-50"
                        >
                            <Camera className="w-4 h-4" />
                        </button>
                        <input
                            type="file"
                            ref={fileInputRef}
                            onChange={handleFileUpload}
                            className="hidden"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                        />
                    </div>

                    <form onSubmit={handleUpdateProfile} className="space-y-4">
                        <div className="space-y-2">
                            <label className="text-[10px] font-bold text-white/20 uppercase tracking-widest ml-1">Nome Completo</label>
                            <div className="relative">
                                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                                <Input
                                    value={fullName}
                                    onChange={(e) => setFullName(e.target.value)}
                                    className="bg-[#0B0B0D] border-white/10 pl-12 h-12 rounded-2xl text-white focus:border-orange/50 transition-all"
                                    placeholder="Seu nome"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label className="text-[10px] font-bold text-white/20 uppercase tracking-widest ml-1">E-mail (Privado)</label>
                            <div className="relative opacity-50">
                                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                                <Input value={user?.email || ""} disabled className="bg-[#0B0B0D] border-white/10 pl-12 h-12 rounded-2xl text-white" />
                            </div>
                        </div>

                        <Button
                            type="submit"
                            disabled={loading || uploading}
                            className="w-full h-12 rounded-2xl bg-orange hover:bg-orange/80 text-white font-bold tracking-widest uppercase shadow-lg shadow-orange/20"
                        >
                            {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                            {loading ? "Salvando..." : "Salvar Alterações"}
                        </Button>
                    </form>

                    <div className="pt-6 border-t border-white/5 space-y-4">
                        <Button
                            variant="ghost"
                            onClick={() => setPasswordModalOpen(true)}
                            className="w-full h-12 rounded-2xl border border-white/5 hover:bg-white/5 text-white/40 hover:text-white transition-all gap-2 justify-start px-6"
                        >
                            <Lock className="w-4 h-4" />
                            Alterar Senha
                        </Button>
                    </div>
                </div>
            </div>

            <Dialog
                open={passwordModalOpen}
                onOpenChange={(open) => {
                    setPasswordModalOpen(open);
                    if (!open) {
                        setCurrentPassword("");
                        setNewPassword("");
                        setConfirmPassword("");
                    }
                }}
            >
                <DialogContent className="bg-[#0B0B0D] border border-white/10 text-white rounded-2xl max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-xl font-bold tracking-widest uppercase text-white">Alterar Senha</DialogTitle>
                        <DialogDescription className="text-white/40 text-sm">Confirme sua senha atual e defina uma nova senha.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleChangePassword} className="space-y-4 mt-4">
                        <div className="space-y-2">
                            <label className="text-[10px] font-bold text-white/20 uppercase tracking-widest">Senha Atual</label>
                            <div className="relative">
                                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                                <Input
                                    type={showCurrentPass ? "text" : "password"}
                                    value={currentPassword}
                                    onChange={(e) => setCurrentPassword(e.target.value)}
                                    className="bg-[#0B0B0D] border-white/10 pl-12 pr-12 h-12 rounded-2xl text-white focus:border-orange/50"
                                    placeholder="Digite sua senha atual"
                                    required
                                />
                                <button type="button" onClick={() => setShowCurrentPass((prev) => !prev)} className="absolute right-4 top-1/2 -translate-y-1/2 text-white/20 hover:text-white/60">
                                    {showCurrentPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label className="text-[10px] font-bold text-white/20 uppercase tracking-widest">Nova Senha</label>
                            <div className="relative">
                                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                                <Input
                                    type={showNewPass ? "text" : "password"}
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    className="bg-[#0B0B0D] border-white/10 pl-12 pr-12 h-12 rounded-2xl text-white focus:border-orange/50"
                                    placeholder="Mínimo 8 caracteres"
                                    minLength={8}
                                    required
                                />
                                <button type="button" onClick={() => setShowNewPass((prev) => !prev)} className="absolute right-4 top-1/2 -translate-y-1/2 text-white/20 hover:text-white/60">
                                    {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label className="text-[10px] font-bold text-white/20 uppercase tracking-widest">Confirmar Nova Senha</label>
                            <div className="relative">
                                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                                <Input
                                    type={showConfirmPass ? "text" : "password"}
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    className="bg-[#0B0B0D] border-white/10 pl-12 pr-12 h-12 rounded-2xl text-white focus:border-orange/50"
                                    placeholder="Repita a nova senha"
                                    minLength={8}
                                    required
                                />
                                <button type="button" onClick={() => setShowConfirmPass((prev) => !prev)} className="absolute right-4 top-1/2 -translate-y-1/2 text-white/20 hover:text-white/60">
                                    {showConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>

                        {newPassword && confirmPassword && newPassword !== confirmPassword && <p className="text-destructive text-xs">As senhas não coincidem</p>}

                        <Button
                            type="submit"
                            disabled={passwordLoading || !currentPassword || !newPassword || !confirmPassword}
                            className="w-full h-12 rounded-2xl bg-orange hover:bg-orange/80 text-white font-bold tracking-widest uppercase shadow-lg shadow-orange/20"
                        >
                            {passwordLoading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Lock className="w-4 h-4 mr-2" />}
                            {passwordLoading ? "Atualizando..." : "Atualizar Senha"}
                        </Button>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}

