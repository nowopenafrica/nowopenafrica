import SmartImg from './SmartImg';

/**
 * A photograph shown whole, never cropped.
 *
 * Placement photos come in every shape: wide panoramas of a gantry, tall
 * shots of a unipole, square crops from an operator's site. `object-cover`
 * into a fixed box cut the board itself off half of them, which is the one
 * part of the picture a buyer came to see. So the picture is contained, and
 * the empty margin is filled with a blurred, dimmed copy of the same photo
 * rather than a grey bar, so the frame still reads as one image.
 */
export default function FullPhoto({
  src,
  alt,
  className = '',
  imgClassName = '',
  loading = 'lazy',
}: {
  src: string;
  alt: string;
  /** Sizes the frame (height or aspect ratio). */
  className?: string;
  imgClassName?: string;
  loading?: 'lazy' | 'eager';
}) {
  return (
    <div className={`relative overflow-hidden bg-gray-900 ${className}`}>
      <img
        src={src}
        alt=""
        aria-hidden="true"
        loading={loading}
        decoding="async"
        className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl"
      />
      <SmartImg
        src={src}
        alt={alt}
        loading={loading}
        className={`relative h-full w-full object-contain ${imgClassName}`}
      />
    </div>
  );
}
