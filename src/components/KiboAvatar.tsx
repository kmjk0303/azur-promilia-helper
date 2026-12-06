import React, { useRef } from 'react';
import { Camera } from 'lucide-react';
import { ElementType } from '../types';
import { ELEMENT_META } from '../data/seedData';
import { resizeImageFileToDataUrl } from '../utils/fastDexScanner';

interface KiboAvatarProps {
  name: string;
  dexNo?: string;
  imageDataUrl?: string;
  element?: ElementType;
  size?: number;
  isSilhouette?: boolean;
  onUpload?: (dataUrl: string) => void;
}

/**
 * 統一的奇波頭像元件：
 * - 有立繪／擷取頭像時顯示清晰圓角頭像框（含屬性微光邊框）
 * - 尚未擷取頭像時顯示屬性色徽章＋奇波首字與編號（絕不空白）
 * - 傳入 onUpload 時支援點擊頭像直接更換或上傳自訂頭像
 */
export const KiboAvatar: React.FC<KiboAvatarProps> = ({
  name,
  dexNo,
  imageDataUrl,
  element = '通用',
  size = 54,
  isSilhouette = false,
  onUpload,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const meta = ELEMENT_META[element] || ELEMENT_META['通用'];
  const cleanName = (name || '?').replace(/^未獲取奇波\s*/, '').trim();
  const initial = cleanName.slice(0, 1) || '?';
  const shortNo = dexNo && dexNo !== 'NO.---' ? dexNo.replace(/^NO\./i, '#') : '';

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpload) return;
    try {
      const url = await resizeImageFileToDataUrl(file, 192, 192, 0.86);
      onUpload(url);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className={`kibo-avatar ${onUpload ? 'kibo-avatar-editable' : ''}`}
      style={{
        width: size,
        height: size,
        borderColor: isSilhouette ? 'rgba(148, 163, 184, 0.35)' : meta.border,
        background: imageDataUrl
          ? 'radial-gradient(circle at 50% 35%, rgba(30, 41, 59, 0.9), rgba(9, 14, 28, 0.96))'
          : `radial-gradient(circle at 30% 25%, ${meta.bg}, rgba(15, 23, 42, 0.95))`,
      }}
      onClick={(e) => {
        if (!onUpload) return;
        e.stopPropagation();
        inputRef.current?.click();
      }}
      title={onUpload ? `${name}（點擊更換奇波頭像）` : name}
    >
      {imageDataUrl ? (
        <img
          src={imageDataUrl}
          alt={name}
          loading="lazy"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center 25%',
            display: 'block',
            filter: isSilhouette ? 'brightness(0.85) contrast(1.1)' : undefined,
          }}
        />
      ) : (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: meta.color,
            lineHeight: 1.05,
          }}
        >
          <span style={{ fontSize: Math.round(size * 0.38), fontWeight: 800 }}>
            {isSilhouette ? '?' : initial}
          </span>
          {shortNo && size >= 44 && (
            <span
              style={{
                fontSize: 9.5,
                opacity: 0.78,
                fontFamily: 'Consolas, monospace',
                marginTop: 1,
              }}
            >
              {shortNo}
            </span>
          )}
        </div>
      )}

      {onUpload && (
        <>
          <div className="kibo-avatar-hover">
            <Camera size={Math.max(12, Math.round(size * 0.28))} />
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleFile}
          />
        </>
      )}
    </div>
  );
};
