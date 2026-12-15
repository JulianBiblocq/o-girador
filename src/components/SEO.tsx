import React from 'react';
import { Helmet } from 'react-helmet-async';
import { useSequencerStore } from '../stores/useSequencerStore';

interface SEOProps {
  title?: string;
  description?: string;
  keywords?: string;
  url?: string;
  image?: string;
  lang?: 'fr' | 'pt';
}

const DEFAULT_SEO = {
  fr: {
    title: 'Sequenciador — Séquenceur circulaire & studio des percussions brésiliennes',
    description:
      "Séquenceur circulaire à 360° et studio d'entraînement pour percussions brésiliennes et collectifs rythmiques (Maracatu, Batucada, Samba, Samba-Reggae, Capoeira). Écoutez, isolez votre pupitre et composez en ligne.",
    keywords:
      'percussions brésiliennes, sequenciador, roda 360, maracatu, batucada, samba, samba-reggae, capoeira, batuque, alfaia, caixa, tarol, gonguê, agbê, mineiro, timbal, toadas, balanço, o-girador',
    htmlLang: 'fr',
    ogLocale: 'fr_FR',
  },
  pt: {
    title: 'Sequenciador — Sequenciador circular e estúdio de percussões brasileiras',
    description:
      'Sequenciador circular em 360° e estúdio de treino para percussões brasileiras e coletivos rítmicos (Maracatu, Batucada, Samba, Samba-Reggae, Capoeira). Escute, isole seu naipe e componha online.',
    keywords:
      'percussão brasileira, sequenciador, roda 360, maracatu, batucada, samba, samba-reggae, capoeira, batuque, alfaia, caixa, tarol, gonguê, agbê, mineiro, timbal, toadas, balanço, o-girador',
    htmlLang: 'pt-BR',
    ogLocale: 'pt_BR',
  },
} as const;

export const SEO: React.FC<SEOProps> = ({
  title,
  description,
  keywords,
  url = 'https://sequenciador.o-girador.com/',
  image = 'https://sequenciador.o-girador.com/og-sequenciador-v2.jpg',
  lang: propLang,
}) => {
  const storeLang = useSequencerStore((s) => s.lang);
  const activeLang: 'fr' | 'pt' = (propLang || storeLang) === 'pt' ? 'pt' : 'fr';
  const defaults = DEFAULT_SEO[activeLang];

  const resolvedTitle = title || defaults.title;
  const resolvedDescription = description || defaults.description;
  const resolvedKeywords = keywords || defaults.keywords;

  return (
    <Helmet htmlAttributes={{ lang: defaults.htmlLang }}>
      <title>{resolvedTitle}</title>
      <meta name="description" content={resolvedDescription} />
      <meta name="keywords" content={resolvedKeywords} />

      <meta property="og:type" content="website" />
      <meta property="og:url" content={url} />
      <meta property="og:locale" content={defaults.ogLocale} />
      <meta property="og:title" content={resolvedTitle} />
      <meta property="og:description" content={resolvedDescription} />
      <meta property="og:image" content={image} />
      <meta property="og:image:secure_url" content={image} />
      <meta property="og:image:type" content="image/jpeg" />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={resolvedTitle} />
      <meta name="twitter:description" content={resolvedDescription} />
      <meta name="twitter:image" content={image} />
    </Helmet>
  );
};
