import React, { useEffect, useRef, useState } from 'react';
import { GeneratedImageSummary, User } from '../types';
import { getUserImages, getUserImageResult } from '../services/auth';
import { Card, LoadingSpinner } from '../components/UI';

/** Busca a imagem só quando o card se aproxima da tela. */
const GalleryCard: React.FC<{ img: GeneratedImageSummary }> = ({ img }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      try {
        const result = await getUserImageResult(img.id);
        if (active) setSrc(result);
      } catch (error) {
        console.error('Erro ao carregar imagem da galeria:', error);
        if (active) setFailed(true);
      }
    }, { rootMargin: '300px' });

    if (ref.current) observer.observe(ref.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [img.id]);

  return (
    <Card className="group hover:shadow-lg transition-shadow overflow-hidden p-0">
      <div ref={ref} className="relative aspect-[3/4] overflow-hidden bg-gray-100">
        {src ? (
          <>
            <img src={src} alt={img.clothingName || 'Look gerado'} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-4">
              <a href={src} download={`vestiubem-${img.id}.png`} className="text-white text-sm font-medium hover:underline">
                Baixar
              </a>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-gray-500">
            {failed ? 'Não foi possível carregar' : <LoadingSpinner />}
          </div>
        )}
      </div>
      <div className="p-3">
        <p className="font-medium text-gray-900 text-sm truncate">{img.clothingName}</p>
        <p className="text-xs text-gray-500">{new Date(img.createdAt).toLocaleDateString()}</p>
      </div>
    </Card>
  );
};

export const Gallery: React.FC<{ user: User }> = ({ user }) => {
  const [images, setImages] = useState<GeneratedImageSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const loadImages = async () => {
      try {
        setImages(await getUserImages(user.id));
      } catch (err) {
        console.error('Erro ao carregar galeria:', err);
        setError(true);
      } finally {
        setLoading(false);
      }
    };
    loadImages();
  }, [user.id]);

  return (
    <div>
      <h1 className="text-3xl font-bold text-gray-900 mb-6">Minha Galeria</h1>

      {loading ? (
        <div className="flex justify-center items-center py-12">
          <LoadingSpinner />
          <span className="ml-2 text-gray-500">Carregando imagens...</span>
        </div>
      ) : error ? (
        <Card className="text-center py-12">
          <p className="text-red-600">Não foi possível carregar sua galeria. Recarregue a página para tentar de novo.</p>
        </Card>
      ) : images.length === 0 ? (
        <Card className="text-center py-12">
          <p className="text-gray-500">Você ainda não gerou nenhuma imagem. Vá ao provador!</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {images.map(img => <GalleryCard key={img.id} img={img} />)}
        </div>
      )}
    </div>
  );
};
