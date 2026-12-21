interface ElOuedEmblemProps {
  className?: string;
  variant?: 'dark' | 'light' | 'print';
}

/**
 * شعار رسمي مستوحى من هوية ولاية الوادي (مدينة الألف قبة وقبة):
 * يجمع بين قباب سوف التقليدية، كثبان الصحراء الذهبية، وسعف النخيل.
 */
export function ElOuedEmblem({
  className = 'w-10 h-10',
  variant = 'dark',
}: ElOuedEmblemProps) {
  const isLight = variant === 'light';
  const isPrint = variant === 'print';

  const bgFill = isPrint ? '#004B27' : isLight ? '#F4F7F5' : '#004B27';
  const borderColor = isLight ? '#006233' : '#FFFFFF';
  const domePrimary = isLight ? '#004B27' : '#FFFFFF';
  const domeSecondary = isLight ? '#3E5E4E' : '#D7E2DC';
  const palmColor = '#006233';
  const duneColor = isLight ? '#006233' : '#D21034';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="شعار منظومة رصد الوادي"
      role="img"
    >
      {/* Shield / Arch frame */}
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="14"
        fill={bgFill}
        stroke={borderColor}
        strokeWidth="2.5"
      />
      {/* Inner subtle arch outline */}
      <path
        d="M12 49V30C12 18.9543 20.9543 10 32 10C43.0457 10 52 18.9543 52 30V49"
        stroke={borderColor}
        strokeOpacity="0.35"
        strokeWidth="1.2"
      />
      {/* Official Algerian crimson star dot motif */}
      <circle cx="32" cy="14" r="2.6" fill="#D21034" />

      {/* Three El Oued Souf Domes (مدينة الألف قبة وقبة) */}
      {/* Left smaller dome */}
      <path
        d="M15 41V35C15 30.8 18.1 27.5 22 27.5C25.9 27.5 29 30.8 29 35V41H15Z"
        fill={domeSecondary}
        fillOpacity="0.92"
      />
      {/* Right smaller dome */}
      <path
        d="M35 41V35C35 30.8 38.1 27.5 42 27.5C45.9 27.5 49 30.8 49 35V41H35Z"
        fill={domeSecondary}
        fillOpacity="0.92"
      />
      {/* Center grand dome */}
      <path
        d="M22.5 42V32.5C22.5 26.7 26.7 21.8 32 20.5C37.3 21.8 41.5 26.7 41.5 32.5V42H22.5Z"
        fill={domePrimary}
      />
      {/* Central arched doorway */}
      <path
        d="M29 42V35.5C29 33.8 30.3 32.5 32 32.5C33.7 32.5 35 33.8 35 35.5V42H29Z"
        fill={bgFill}
      />
      {/* Side dome subtle arches */}
      <path
        d="M20.5 41V37.2C20.5 36.2 21.2 35.5 22 35.5C22.8 35.5 23.5 36.2 23.5 37.2V41H20.5Z"
        fill={bgFill}
        fillOpacity="0.7"
      />
      <path
        d="M40.5 41V37.2C40.5 36.2 41.2 35.5 42 35.5C42.8 35.5 43.5 36.2 43.5 37.2V41H40.5Z"
        fill={bgFill}
        fillOpacity="0.7"
      />

      {/* Desert dune sweep */}
      <path
        d="M9 44.5C18 40.5 28 46.8 38 43.5C45 41.2 50.5 42 55 44.2V47.5C55 49.4 53.4 51 51.5 51H12.5C10.6 51 9 49.4 9 47.5V44.5Z"
        fill={duneColor}
      />

      {/* Oasis palm fronds accent */}
      <path
        d="M32 49C32 46.5 33.8 45.2 36.5 44.8"
        stroke={palmColor}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M32 49C32 46.5 30.2 45.2 27.5 44.8"
        stroke={palmColor}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="32" cy="49.5" r="1.4" fill={palmColor} />
    </svg>
  );
}
