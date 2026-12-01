import React, { useState, useEffect } from 'react';
import { AfinadorCordelBadgeSvg } from './LandingCordelIcons';
import { buildLandingDockItems } from './landingEcosystemDockData';

interface LandingFooterProps {
  isFr: boolean;
  organizadorGroupLogo?: string | null;
  mostradorHref: string;
  onLanguageSelect: (lang: 'fr' | 'pt') => void;
  onLaunchOrquestrador: (e: React.MouseEvent) => void;
  onCurrentAppClick: (e: React.MouseEvent) => void;
  onLaunchOrganizador: (e: React.MouseEvent) => void;
  onLaunchCantador: (e: React.MouseEvent) => void;
  onLaunchDancador: (e: React.MouseEvent) => void;
  onLaunchAfinador: (e: React.MouseEvent) => void;
  onLaunchMostrador: (e: React.MouseEvent) => void;
  onOpenLegal?: () => void;
  currentUser: unknown;
}

const DEFAULT_ORG_ICON = '/ecosystem/organizador.png';

export const LandingFooter: React.FC<LandingFooterProps> = ({
  isFr,
  organizadorGroupLogo,
  mostradorHref,
  onLanguageSelect,
  onLaunchOrquestrador,
  onCurrentAppClick,
  onLaunchOrganizador,
  onLaunchCantador,
  onLaunchDancador,
  onLaunchAfinador,
  onLaunchMostrador,
  onOpenLegal,
  currentUser,
}) => {
  const [groupLogoFailed, setGroupLogoFailed] = useState(false);
  const [afinadorPngFailed, setAfinadorPngFailed] = useState(false);
  useEffect(() => { setGroupLogoFailed(false); }, [organizadorGroupLogo]);

  const useCustomGroupBadge = Boolean(organizadorGroupLogo && !groupLogoFailed);
  const orgImgSrc = useCustomGroupBadge ? organizadorGroupLogo! : DEFAULT_ORG_ICON;

  const dockItems = buildLandingDockItems({
    isFr,
    currentUser,
    orgImgSrc,
    useCustomGroupBadge,
    mostradorHref,
    onGroupLogoError: () => setGroupLogoFailed(true),
    onAfinadorImgError: () => setAfinadorPngFailed(true),
    onLaunchOrquestrador,
    onCurrentAppClick,
    onLaunchOrganizador,
    onLaunchCantador,
    onLaunchDancador,
    onLaunchAfinador,
    onLaunchMostrador,
  });

  const badgeCls =
    'relative w-10 h-10 md:w-12 md:h-12 p-0 rounded-full overflow-hidden border-2 border-[var(--cordel-border-strong)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] bg-[var(--cordel-paper-surface)] flex items-center justify-center group-hover:scale-105 transition-transform';
  const activeBadgeCls =
    'relative w-10 h-10 md:w-12 md:h-12 p-0 rounded-full overflow-hidden border-2 border-[var(--cordel-wood)] ring-2 ring-[var(--cordel-accent-readable)] bg-[var(--cordel-paper-surface)] shadow-inner translate-y-[1px] flex items-center justify-center';
  const imgCls = 'w-full h-full object-cover block select-none pointer-events-none';
  const tooltipCls =
    'pointer-events-none absolute bottom-full mb-2 px-2 py-0.5 whitespace-nowrap bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] border border-[var(--cordel-border-strong)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] font-serif text-[10px] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity z-30';

  return (
    <footer className="w-full relative border-t-2 border-[var(--cordel-border)] py-5 px-4 sm:px-6 bg-[var(--cordel-surface)] z-20 mt-4">
      <div className="max-w-6xl mx-auto flex flex-col lg:flex-row items-center justify-between gap-4 text-center">
        <div className="font-cactus text-xs text-[var(--cordel-text)] tracking-wider select-none flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          <span className="opacity-85">O GIRADOR (C) 2026-2027</span>
          <span className="opacity-45">·</span>
          <a
            href="#legal"
            onClick={(e) => {
              e.preventDefault();
              if (onOpenLegal) onOpenLegal();
              else window.location.hash = 'legal';
            }}
            className="text-[var(--cordel-text)] hover:text-[var(--cordel-accent-readable)] font-bold underline transition-colors cursor-pointer"
          >
            {isFr ? 'Mentions légales & CGU' : 'Termos de Uso & Privacidade'}
          </a>
        </div>

        <nav aria-label={isFr ? 'Écosystème O Girador' : 'Ecossistema O Girador'} className="flex flex-wrap items-start justify-center gap-3 sm:gap-4 md:gap-5">
          {dockItems.map((item) =>
            item.isCurrent ? (
              <button key={item.key} type="button" onClick={item.onClick} title={item.title} aria-label={item.title} aria-current="page" className="group relative flex flex-col items-center gap-1 p-0 bg-transparent border-0 cursor-default">
                <span role="tooltip" className={tooltipCls}>{item.subtitle}</span>
                <span className={activeBadgeCls}>
                  <img src={item.imgSrc} alt={item.label} className={imgCls} />
                </span>
                <span className="font-cactus text-[10px] font-bold text-[var(--cordel-accent-readable)] leading-tight tracking-wide">{item.label}</span>
              </button>
            ) : (
              <a key={item.key} href={item.href} onClick={item.onClick} target="_blank" rel="noopener noreferrer" title={item.title} aria-label={item.title} className="group relative flex flex-col items-center gap-1 no-underline cursor-pointer">
                <span role="tooltip" className={tooltipCls}>{item.subtitle}</span>
                <span className={badgeCls}>
                  {item.key === 'afinador' && afinadorPngFailed ? (
                    <AfinadorCordelBadgeSvg />
                  ) : item.ringOverlaySrc ? (
                    <>
                      <span className="w-[90%] h-[90%] rounded-full overflow-hidden flex items-center justify-center">
                        <img src={item.imgSrc} alt={item.label} onError={item.onImgError} className="w-[88%] h-[88%] object-contain block select-none pointer-events-none" />
                      </span>
                      <img src={item.ringOverlaySrc} alt="" aria-hidden="true" onError={item.onImgError} className="absolute inset-0 w-full h-full object-cover block select-none pointer-events-none" />
                    </>
                  ) : (
                    <img src={item.imgSrc} alt={item.label} onError={item.onImgError} className={imgCls} />
                  )}
                </span>
                <span className="font-cactus text-[10px] font-bold text-[var(--cordel-text)] group-hover:text-[var(--cordel-accent-readable)] leading-tight tracking-wide transition-colors">{item.label}</span>
              </a>
            )
          )}
        </nav>

        <div className="inline-flex border-2 border-[var(--cordel-border-strong)] bg-[var(--cordel-surface-elevated)] font-cactus text-xs select-none cordel-wood-shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => onLanguageSelect('fr')}
            className={`px-3 py-1 cursor-pointer transition-colors ${isFr ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)] font-bold' : 'bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] hover:bg-[var(--cordel-wood)] hover:text-[var(--cordel-on-accent)]'}`}
          >
            FR
          </button>
          <button
            type="button"
            onClick={() => onLanguageSelect('pt')}
            className={`px-3 py-1 border-l-2 border-[var(--cordel-border-strong)] cursor-pointer transition-colors ${!isFr ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)] font-bold' : 'bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] hover:bg-[var(--cordel-wood)] hover:text-[var(--cordel-on-accent)]'}`}
          >
            BR
          </button>
        </div>
      </div>
    </footer>
  );
};
