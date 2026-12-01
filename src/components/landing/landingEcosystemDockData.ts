import React from 'react';
import { getEcosystemUrl } from '../../constants/ecosystemUrls';
import { SHOW_AFINADOR, SHOW_DANCADOR } from '../../constants/featureFlags';

export interface LandingDockItem {
  key: 'orquestrador' | 'sequenciador' | 'organizador' | 'cantador' | 'dancador' | 'afinador' | 'mostrador';
  label: string;
  subtitle: string;
  title: string;
  imgSrc: string;
  ringOverlaySrc?: string;
  href?: string;
  isCurrent?: boolean;
  onClick: (e: React.MouseEvent) => void;
  onImgError?: () => void;
}

export interface BuildLandingDockParams {
  isFr: boolean;
  currentUser: unknown;
  orgImgSrc: string;
  useCustomGroupBadge: boolean;
  mostradorHref: string;
  onGroupLogoError: () => void;
  onAfinadorImgError: () => void;
  onLaunchOrquestrador: (e: React.MouseEvent) => void;
  onCurrentAppClick: (e: React.MouseEvent) => void;
  onLaunchOrganizador: (e: React.MouseEvent) => void;
  onLaunchCantador: (e: React.MouseEvent) => void;
  onLaunchDancador: (e: React.MouseEvent) => void;
  onLaunchAfinador: (e: React.MouseEvent) => void;
  onLaunchMostrador: (e: React.MouseEvent) => void;
}

export function buildLandingDockItems(p: BuildLandingDockParams): LandingDockItem[] {
  const items: (LandingDockItem | null)[] = [
    {
      key: 'orquestrador',
      label: 'Orquestrador',
      subtitle: 'Hub central',
      title: 'Orquestrador — Hub central',
      imgSrc: '/ecosystem/orquestrador.png',
      href: getEcosystemUrl('orquestrador'),
      onClick: p.onLaunchOrquestrador,
    },
    {
      key: 'sequenciador',
      label: 'Sequenciador',
      subtitle: p.isFr ? 'Actif' : 'Ativo',
      title: p.isFr ? 'Sequenciador — Atelier circulaire (Actif)' : 'Sequenciador — Oficina circular (Ativo)',
      imgSrc: '/ecosystem/sequenciador.png',
      isCurrent: true,
      onClick: p.onCurrentAppClick,
    },
    {
      key: 'organizador',
      label: 'Organizador',
      subtitle: p.isFr ? 'Vie du groupe' : 'Gestão do grupo',
      title: p.isFr ? "Organizador — Gestion d'association" : 'Organizador — Gestão do grupo',
      imgSrc: p.orgImgSrc,
      ringOverlaySrc: p.useCustomGroupBadge ? '/ecosystem/organizador-ring.png' : undefined,
      href: !p.currentUser ? 'https://organizador.o-girador.com/demo' : getEcosystemUrl('organizador'),
      onClick: p.onLaunchOrganizador,
      onImgError: p.useCustomGroupBadge ? p.onGroupLogoError : undefined,
    },
    {
      key: 'cantador',
      label: 'Cantador',
      subtitle: p.isFr ? 'Chant & Toadas' : 'Canto & Toadas',
      title: p.isFr ? 'Cantador — Laboratoire vocal & Toadas' : 'Cantador — Laboratório vocal & Toadas',
      imgSrc: '/ecosystem/cantador.png',
      href: getEcosystemUrl('cantador'),
      onClick: p.onLaunchCantador,
    },
    SHOW_DANCADOR
      ? {
          key: 'dancador',
          label: 'Dançador',
          subtitle: p.isFr ? 'Chorégraphie' : 'Coreografia',
          title: p.isFr ? 'Dançador — Chorégraphie' : 'Dançador — Coreografia',
          imgSrc: '/ecosystem/dancador.png',
          href: getEcosystemUrl('dancador'),
          onClick: p.onLaunchDancador,
        }
      : null,
    SHOW_AFINADOR
      ? {
          key: 'afinador',
          label: 'Afinador',
          subtitle: p.isFr ? 'Accordage & Lutherie' : 'Afinação & Luteria',
          title: p.isFr ? 'Afinador — Accordage & Lutherie' : 'Afinador — Afinação & Luteria',
          imgSrc: '/ecosystem/afinador.png',
          href: getEcosystemUrl('afinador'),
          onClick: p.onLaunchAfinador,
          onImgError: p.onAfinadorImgError,
        }
      : null,
    {
      key: 'mostrador',
      label: 'Mostrador',
      subtitle: p.isFr ? 'Carte & Vitrine' : 'Mapa & Vitrine',
      title: p.isFr ? 'Mostrador — Carte & Vitrine' : 'Mostrador — Mapa & Vitrine',
      imgSrc: '/ecosystem/mostrador.png',
      href: p.mostradorHref,
      onClick: p.onLaunchMostrador,
    },
  ];

  return items.filter((item): item is LandingDockItem => item !== null);
}
