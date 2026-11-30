import zandoIcon from '../../../../assets/icons/uqicozando.jpeg';

/**
 * Marque Zando officielle : l'icône image validée pour l'app et l'APK.
 * Carré à coins arrondis (style icône d'app) avec zoom intelligent :
 * l'image couvre le cadre et est légèrement agrandie (`zoom`) pour que
 * le motif remplisse bien le cadre sans bandes vides.
 */
export function ZandoMark({
  size = 28,
  zoom = 1.12,
  radius = '24%',
  className,
}: {
  size?: number;
  /** Facteur de zoom dans le cadre (1 = cover simple, >1 = rempli). */
  zoom?: number;
  /** Arrondi des coins en % de la taille (24% ≈ squircle iOS). */
  radius?: string;
  className?: string;
}) {
  return (
    <span
      className={className}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        overflow: 'hidden',
        display: 'inline-flex',
        flex: 'none',
        background: '#000',
      }}
    >
      <img
        src={zandoIcon}
        alt=""
        decoding="async"
        draggable={false}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${zoom})`,
          transformOrigin: 'center',
        }}
      />
    </span>
  );
}
