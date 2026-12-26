import { Film } from 'lucide-react';

import EmbedThumb from '../../EmbedThumb';
import SmartImg from '../../SmartImg';
import { mediaKindOf, videoThumbnailSrc } from '../../../lib/galleryMedia';

/** A still of a picture, a video file or a platform post, by its address. */
export default function MediaThumb({ src, alt, className = '', small }: { src?: string | null; alt: string; className?: string; /** Too small to load a post into. */ small?: boolean }) {
  const kind = mediaKindOf(src);
  if (kind === 'video') return <video src={videoThumbnailSrc(src!)} aria-label={alt || 'Video'} muted playsInline preload="metadata" className={`bg-black ${className}`} />;
  if (kind === 'embed') {
    return small
      ? <span className={`flex items-center justify-center bg-gray-100 text-gray-500 dark:bg-gray-800 ${className}`}><Film size={18} /></span>
      : <div className={`relative overflow-hidden ${className}`}><EmbedThumb url={src!} alt={alt} /></div>;
  }
  return <SmartImg src={src} alt={alt} className={className} />;
}
