import React, { useState, useEffect, useCallback } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import { ChevronLeft, ChevronRight, MessageSquare, User, Wand2, Download } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { resolveGallery, type ResolvedGalleryItem } from "@/lib/localGallery";
import { downloadOriginalMedia } from "@/lib/sharedMedia";

export default function PublicGallery() {
    const { user, profile } = useAuth();
    const [emblaRef, emblaApi] = useEmblaCarousel({
        loop: true,
        align: 'start',
        dragFree: true
    });
    const [selectedItem, setSelectedItem] = useState<ResolvedGalleryItem | null>(null);
    const [galleryItems, setGalleryItems] = useState<ResolvedGalleryItem[]>([]);
    const [isHovered, setIsHovered] = useState(false);

    const scrollPrev = useCallback(() => emblaApi && emblaApi.scrollPrev(), [emblaApi]);
    const scrollNext = useCallback(() => emblaApi && emblaApi.scrollNext(), [emblaApi]);

    const renderAvatar = (item: ResolvedGalleryItem, size: "small" | "large") => {
        const avatarUrl = item.userId === user?.id ? profile?.avatar_url : null;
        return (
            <div className={`${size === "large" ? "w-12 h-12" : "w-7 h-7"} shrink-0 rounded-full overflow-hidden bg-orange/20 flex items-center justify-center border border-orange/30`}>
                {avatarUrl ? (
                    <img src={avatarUrl} alt={`Foto de ${item.fullName}`} className="w-full h-full object-cover" />
                ) : (
                    <User className={`${size === "large" ? "w-6 h-6" : "w-4 h-4"} text-orange`} />
                )}
            </div>
        );
    };

    useEffect(() => {
        let active = true;
        const load = () => void resolveGallery().then((items) => active && setGalleryItems(items.slice(0, 20)));
        load();
        window.addEventListener("unicfilm:gallery", load);
        return () => {
            active = false;
            window.removeEventListener("unicfilm:gallery", load);
        };
    }, []);

    useEffect(() => {
        if (!emblaApi || isHovered) return;

        const intervalId = setInterval(() => {
            emblaApi.scrollNext();
        }, 3000);

        return () => clearInterval(intervalId);
    }, [emblaApi, isHovered]);

    if (galleryItems.length === 0) return null;

    return (
        <div className="w-full py-10 space-y-6 animate-fade-in" onMouseEnter={() => setIsHovered(true)} onMouseLeave={() => setIsHovered(false)}>
            <div className="flex items-center justify-between px-4 md:px-0">
                <div className="flex items-center gap-3">
                    <div className="w-2 h-2 rounded-full bg-orange animate-pulse" />
                    <h3 className="text-xl md:text-2xl font-display tracking-[0.25em] uppercase text-white drop-shadow-[0_0_15px_rgba(242,142,56,0.3)]">
                        Galeria Geral
                    </h3>
                </div>
                <div className="flex gap-2">
                    <button
                        onClick={scrollPrev}
                        className="p-2 rounded-full border border-[hsl(var(--border))] hover:border-orange/50 hover:bg-orange/5 text-[hsl(var(--text-dim))] hover:text-orange transition-all"
                    >
                        <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                        onClick={scrollNext}
                        className="p-2 rounded-full border border-[hsl(var(--border))] hover:border-orange/50 hover:bg-orange/5 text-[hsl(var(--text-dim))] hover:text-orange transition-all"
                    >
                        <ChevronRight className="w-4 h-4" />
                    </button>
                </div>
            </div>

            <div className="overflow-hidden cursor-grab active:cursor-grabbing pb-8" ref={emblaRef}>
                <div className="flex px-[1px]">
                    {galleryItems.map((item) => (
                        <div
                            key={item.id}
                            className="flex-[0_0_260px] sm:flex-[0_0_300px] min-w-0 pl-6"
                        >
                            <div
                                onClick={() => setSelectedItem(item)}
                                className="group relative aspect-[3/4] rounded-2xl overflow-hidden border border-[hsl(var(--border))] bg-[hsl(var(--surface))] transition-all duration-500 hover:scale-[1.02] hover:shadow-[0_20px_40px_rgba(0,0,0,0.6)] cursor-pointer"
                            >
                                {item.mediaType === "video" ? (
                                    <video src={item.displayUrl} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                                ) : (
                                    <img
                                        src={item.displayUrl}
                                        alt={`Criação de ${item.fullName}`}
                                        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                                    />
                                )}

                                {/* Overlay */}
                                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-80 group-hover:opacity-100 transition-opacity" />

                                {/* Content */}
                                <div className="absolute bottom-0 left-0 right-0 p-5 space-y-3 translate-y-2 group-hover:translate-y-0 transition-transform duration-500">
                                    <div className="flex items-center gap-2">
                                        {renderAvatar(item, "small")}
                                        <span className="text-xs font-bold text-white tracking-widest uppercase">{item.fullName}</span>
                                    </div>
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] text-orange/80 font-bold tracking-[0.2em] uppercase">{item.mediaType === "video" ? "Vídeo" : "Imagem"}</span>
                                        <div className="px-2 py-0.5 rounded-full bg-white/10 text-[8px] text-white/60 tracking-tighter uppercase backdrop-blur-md">Clique p/ Prompt</div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <Dialog open={!!selectedItem} onOpenChange={() => setSelectedItem(null)}>
                <DialogContent className="sm:max-w-[550px] bg-[hsl(var(--surface-elevated))] border-[hsl(var(--border))] text-[hsl(var(--text-primary))] rounded-3xl p-6 overflow-hidden !fixed !top-1/2 !left-1/2 !-translate-x-1/2 !-translate-y-1/2">
                    <div className="space-y-6">
                        <div className="flex items-center gap-4">
                            {selectedItem && renderAvatar(selectedItem, "large")}
                            <div>
                                <h2 className="text-xl font-display tracking-[0.15em] uppercase text-white">Criação de {selectedItem?.fullName}</h2>
                                <div className="flex items-center gap-2">
                                    <span className="text-[10px] text-orange font-bold tracking-[0.3em] uppercase">{selectedItem?.mediaType === "video" ? "Vídeo" : "Imagem"}</span>
                                </div>
                            </div>
                        </div>

                        <div className="relative aspect-video rounded-2xl overflow-hidden border border-white/5 shadow-2xl">
                            {selectedItem?.mediaType === "video" ? (
                                <video src={selectedItem.displayUrl} controls className="w-full h-full object-contain" />
                            ) : (
                                <img src={selectedItem?.displayUrl} alt="Criação" className="w-full h-full object-contain" />
                            )}
                        </div>

                        {selectedItem && (
                            <button
                                type="button"
                                onClick={() => downloadOriginalMedia(
                                    selectedItem.displayUrl,
                                    selectedItem.mediaType === "video" ? "unicfilm-video.mp4" : "unicfilm-image.png",
                                )}
                                className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange px-5 py-3 text-[10px] font-bold tracking-widest text-white transition-colors hover:bg-orange/90"
                            >
                                <Download className="h-4 w-4" /> DOWNLOAD ORIGINAL
                            </button>
                        )}

                        <div className="space-y-4">
                            <div className="flex items-center gap-2 text-orange">
                                <Wand2 className="w-4 h-4" />
                                <span className="text-xs font-bold tracking-[0.3em] uppercase">Prompt de Criação</span>
                            </div>
                            <div className="relative group">
                                <div className="absolute -inset-1 bg-gradient-to-r from-orange/20 to-orange/5 rounded-2xl blur opacity-25 group-hover:opacity-40 transition-opacity" />
                                <div className="relative p-5 rounded-xl bg-black/60 border border-white/10 text-sm text-[hsl(var(--text-secondary))] italic leading-relaxed backdrop-blur-xl">
                                    "{selectedItem?.content}"
                                </div>
                            </div>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
