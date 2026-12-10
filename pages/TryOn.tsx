import React, { useState, useRef, useEffect } from 'react';
import { Button, Card, LoadingSpinner } from '../components/UI';
import { ClothingItem, User } from '../types';
import { generateTryOnImage, fileToAsset } from '../services/gemini';
import { saveGeneratedImage, getClothingItems } from '../services/auth';

interface TryOnProps {
  user: User;
  onNavigate?: (page: string) => void;
}

export const TryOn: React.FC<TryOnProps> = ({ user, onNavigate }) => {
  const [userImage, setUserImage] = useState<File | null>(null);
  const [userImagePreview, setUserImagePreview] = useState<string>('');
  
  const [catalog, setCatalog] = useState<ClothingItem[]>([]);
  const [selectedClothing, setSelectedClothing] = useState<ClothingItem | null>(null);
  
  const [customClothingImage, setCustomClothingImage] = useState<File | null>(null);
  const [customClothingPreview, setCustomClothingPreview] = useState<string>('');
  
  const [isGenerating, setIsGenerating] = useState(false);
  const [resultImage, setResultImage] = useState<string | null>(null);
  const [showResultModal, setShowResultModal] = useState(false);
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const clothingInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Load dynamic catalog
    const loadCatalog = async () => {
      const items = await getClothingItems();
      setCatalog(items);
    };
    loadCatalog();
  }, []);

  const handleUserImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setUserImage(file);
      setUserImagePreview(URL.createObjectURL(file));
      setResultImage(null);
    }
  };

  const handleCustomClothingChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setCustomClothingImage(file);
      setCustomClothingPreview(URL.createObjectURL(file));
      setSelectedClothing(null); // Deselect preset
      setResultImage(null);
    }
  };

  const handleSelectClothing = (item: ClothingItem) => {
    setSelectedClothing(item);
    setCustomClothingImage(null);
    setCustomClothingPreview('');
    setResultImage(null);
  };

  const handleGenerate = async () => {
    if (!userImage) {
      setError('Por favor, envie sua foto primeiro.');
      return;
    }
    if (!selectedClothing && !customClothingImage) {
      setError('Por favor, selecione uma roupa ou envie uma foto de roupa.');
      return;
    }

    setIsGenerating(true);
    setError('');
    setResultImage(null);

    try {
      const userAsset = await fileToAsset(userImage);
      let clothingAsset;

      if (customClothingImage) {
        clothingAsset = await fileToAsset(customClothingImage);
      } else if (selectedClothing) {
        // Fetch the mock image and convert to blob then asset
        // Note: In production, you might need a proxy to avoid CORS issues if loading external images directly
        try {
          const response = await fetch(selectedClothing.image_url);
          const blob = await response.blob();
          const file = new File([blob], "clothing.jpg", { type: blob.type });
          clothingAsset = await fileToAsset(file);
        } catch (e) {
           throw new Error("Não foi possível carregar a imagem da roupa selecionada (Bloqueio CORS ou URL inválida). Tente fazer o upload manual da imagem.");
        }
      }

      if (!clothingAsset) throw new Error("Erro ao processar imagem da roupa");

      const generatedBase64 = await generateTryOnImage(userAsset, clothingAsset);
      const generatedUrl = `data:image/png;base64,${generatedBase64}`;
      
      setResultImage(generatedUrl);
      setShowResultModal(true);

      // Save to history
      await saveGeneratedImage({
        userId: user.id,
        originalUserImage: userImagePreview, // Ideally upload these to a cloud storage, here storing DataURL for demo
        clothingImage: customClothingPreview || selectedClothing?.image_url || '',
        resultImage: generatedUrl,
        clothingName: selectedClothing?.name || 'Roupa Personalizada'
      });

    } catch (err: any) {
      setError(err.message || "Erro desconhecido ao gerar imagem.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-32">
      {/* Left Panel: Inputs */}
      <div className="lg:col-span-4 space-y-6">
        
        {/* Step 1: User Photo */}
        <Card>
          <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
            <span className="bg-brand-100 text-brand-700 w-8 h-8 rounded-full flex items-center justify-center text-sm">1</span>
            Sua Foto
          </h2>
          <div 
            className="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center cursor-pointer hover:bg-gray-50 transition-colors aspect-[3/4] flex flex-col items-center justify-center relative overflow-hidden"
            onClick={() => fileInputRef.current?.click()}
          >
            {userImagePreview ? (
              <img src={userImagePreview} alt="User" className="absolute inset-0 w-full h-full object-cover" />
            ) : (
              <div className="text-gray-400">
                <svg className="mx-auto h-12 w-12" stroke="currentColor" fill="none" viewBox="0 0 48 48">
                  <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <p className="mt-2 text-sm">Clique para enviar foto</p>
              </div>
            )}
            <input 
              type="file" 
              ref={fileInputRef} 
              className="hidden" 
              accept="image/*"
              onChange={handleUserImageChange}
            />
          </div>
        </Card>

        {/* Step 2: Clothing Selection */}
        <Card>
          <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
            <span className="bg-brand-100 text-brand-700 w-8 h-8 rounded-full flex items-center justify-center text-sm">2</span>
            Escolha a Roupa
          </h2>
          
          <div className="mb-4">
             <div 
                className={`border-2 border-dashed border-gray-300 rounded-lg p-4 text-center cursor-pointer hover:bg-gray-50 transition-colors h-24 flex items-center justify-center ${customClothingPreview ? 'border-brand-500 bg-brand-50' : ''}`}
                onClick={() => clothingInputRef.current?.click()}
              >
                {customClothingPreview ? (
                   <div className="flex items-center gap-2">
                      <img src={customClothingPreview} className="h-16 w-16 object-cover rounded" />
                      <span className="text-sm font-medium text-brand-700">Imagem enviada</span>
                   </div>
                ) : (
                  <p className="text-sm text-gray-500">Enviar foto de roupa personalizada</p>
                )}
                <input 
                  type="file" 
                  ref={clothingInputRef} 
                  className="hidden" 
                  accept="image/*"
                  onChange={handleCustomClothingChange}
                />
             </div>
          </div>

          <p className="text-xl font-semibold text-gray-500 mb-2">Ou escolha do catálogo Shein:</p>
          {catalog.length === 0 ? (
            <p className="text-xs text-gray-400 italic p-2">Nenhum item no catálogo. Adicione via Admin.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 min-h-[750px] overflow-y-auto pr-1">
              {catalog.map(item => (
                <div
                  key={item.id}
                  className={`min-h-[350px] cursor-pointer rounded-lg overflow-hidden border-2 relative group ${selectedClothing?.id === item.id ? 'border-brand-500 ring-2 ring-brand-200' : 'border-transparent'}`}
                  onClick={() => handleSelectClothing(item)}
                >
                  <img src={item?.image_url || '/fallback.png'} alt={item.name} className="w-full h-80 object-cover" />
                  <div className="p-1.5 bg-white">
                    <div className="text-xs font-medium truncate">{item.name}</div>
                    <div className="text-[10px] text-gray-500 truncate">{item.description}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

      </div>

      {/* Right Panel: Result */}
      <div className="lg:col-span-8">
        <Card className="h-full min-h-[500px] flex flex-col items-center justify-center bg-gray-50/50">
            {!resultImage && !isGenerating && (
              <div className="text-center text-gray-400 p-8">
                <div className="text-6xl mb-4">👗</div>
                <h3 className="text-xl font-semibold mb-2">Pronta para experimentar?</h3>
                <p>Envie sua foto e escolha uma roupa para ver a mágica acontecer.</p>
              </div>
            )}

            {isGenerating && (
              <div className="text-center">
                <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-brand-600 mx-auto mb-4"></div>
                <p className="text-brand-600 font-medium animate-pulse">A IA está desenhando seu novo look...</p>
              </div>
            )}

            {resultImage && !showResultModal && (
              <div className="text-center p-8">
                <p className="text-gray-500 mb-4">Seu look está pronto!</p>
                <Button onClick={() => setShowResultModal(true)}>
                  👀 Ver resultado
                </Button>
              </div>
            )}
        </Card>
      </div>

      {/* Result Modal */}
      {resultImage && showResultModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setShowResultModal(false)}
        >
          <div
            className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl p-4 sm:p-6 flex flex-col items-center animate-fade-in"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Resultado do provador"
          >
            <button
              type="button"
              onClick={() => setShowResultModal(false)}
              className="absolute top-3 right-3 z-10 w-9 h-9 flex items-center justify-center rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors"
              aria-label="Fechar"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <img src={resultImage} alt="Resultado" className="max-h-[65vh] rounded-lg shadow-lg mb-6 object-contain" />

            <div className="flex flex-wrap justify-center gap-4">
              <a href={resultImage} download="meu-look-vestiubem.png">
                <Button variant="outline">⬇️ Baixar Imagem</Button>
              </a>
              <Button onClick={() => onNavigate?.('shein-gallery')}>
                🛍️ Comprar na Shein
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Floating CTA */}
      <div className="fixed inset-x-0 bottom-0 z-40 pointer-events-none">
        <div
          className="mx-auto max-w-3xl px-4 sm:px-6"
          style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        >
          <div className="pointer-events-auto flex flex-col gap-2">
            {error && (
              <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm border border-red-100 shadow-lg">
                {error}
              </div>
            )}
            <div className="rounded-2xl bg-white/90 backdrop-blur-md p-1.5 shadow-2xl ring-1 ring-black/5">
              <Button
                className="w-full py-4 text-lg shadow-none flex items-center justify-center gap-2"
                onClick={handleGenerate}
                disabled={isGenerating}
              >
                {isGenerating ? <><LoadingSpinner /> Processando...</> : 'Provar roupa agora!'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};