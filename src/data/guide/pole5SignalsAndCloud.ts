import { SHOW_DANCADOR } from '../../constants/featureFlags';
import { GuideActionCard } from './guideTypes';
import { GUIDE_MEDIA_MANIFEST } from './guideMediaManifest';

export const POLE_5_SIGNALS_AND_CLOUD_CARDS: GuideActionCard[] = [
  {
    id: 'p5-3',
    poleId: 'pole-5',
    level: 'studio',
    ...GUIDE_MEDIA_MANIFEST['p5-3'],
    shortcut: 'O > Signaux · Galerie',
    shortcutPt: 'O > Sinais · Galeria',
    titleFr: 'Signaux Visuels du Mestre, Labo Photo & Galerie des Signes intégrée',
    titlePt: 'Sinais Visuais do Mestre, Labo Foto & Galeria de Sinais integrada',
    goalFr: 'Graver, retoucher et uniformiser les gestes d’appel au centre de la Roda comme dans la rue.',
    goalPt: 'Gravar, retocar e padronizar os gestos de chamada no centro da Roda como no cortejo real.',
    contextFr: 'Dans un cortège bruyant, le Mestre dirige le Batuque autant par le geste codifié des mains et des bras que par l’Apito. Sequenciador grave ces gestes en esthétique Xilogravura au cœur de la Roda.',
    contextPt: 'No cortejo, o Mestre comanda o Batuque tanto pelos gestos codificados de mãos e braços quanto pelo Apito. O Sequenciador grava esses sinais em estilo Xilogravura no centro da Roda.',
    stepsFr: [
      'Ouvrez A Oficina [O] > Édition & Scène > Signaux du Mestre (ou l’onglet Signaux du panneau droit, ou Signes du Mestre sur mobile) et capturez une photo fixe ou une séquence sur 4 temps.',
      'Activez le détourage automatique, sculptez les curseurs de gravure sur bois Cordel (Luminosité, Seuil Noir, Contours Sobel, Grain bois, Cadrage sur les mains) et mémorisez vos profils de réglages sauvegardés.',
      'Depuis la Galerie des Signes intégrée, rouvrez n’importe quel signe existant pour une retouche a posteriori ou utilisez [ Copier style ] pour appliquer instantanément le même rendu à une nouvelle photo.',
      'Dans la Timeline ou le panneau Signaux, associez chaque signe à la mesure d’appel souhaitée : il s’affichera au médaillon central juste à temps pour préparer les musiciens.',
    ],
    stepsPt: [
      'Abra A Oficina [O] > Edição & Palco > Sinais do Mestre (ou a aba Sinais no painel direito, ou Sinais do Mestre no celular) e capture 1 foto fixa ou sequência de 4 tempos.',
      'Ative o recorte automático, ajuste os controles de gravura Cordel (Brilho, Limiar preto, Contornos Sobel, Veio da madeira, Enquadramento das mãos) e salve seus perfis de ajustes favoritos.',
      'Pela Galeria de Sinais integrada, reabra qualquer sinal para retoque posterior ou use [ Copiar estilo ] para aplicar exatamente a mesma estética a uma nova foto.',
      'Na Linha do Tempo ou no painel Sinais, vincule cada sinal ao compasso da chamada: ele surgirá no medalhão central preparando os músicos.',
    ],
    tipFr: 'Combiner un profil de réglages sauvegardé et [ Copier style ] dans la Galerie permet d’harmoniser en quelques secondes toute la collection visuelle de votre Nação.',
    tipPt: 'Combinar um perfil salvo com [ Copiar estilo ] na Galeria permite padronizar em segundos toda a coleção visual da sua Nação.',
  },
  {
    id: 'p5-4',
    poleId: 'pole-5',
    level: 'studio',
    ...GUIDE_MEDIA_MANIFEST['p5-4'],
    shortcut: 'Sauvegarder · WAV · Cloud',
    shortcutPt: 'Salvar · WAV · Nuvem',
    titleFr: 'Cloud 100 %, Accès Invité (30 mes.), Brouillons (isDraft) & Bounce WAV',
    titlePt: 'Nuvem 100 %, Acesso Visitante (30 comp.), Rascunhos (isDraft) & WAV',
    goalFr: 'Publier ses arrangements sans aucun fichier local, exporter un master -14 LUFS et gérer les droits d’accès.',
    goalPt: 'Publicar arranjos sem arquivos locais, exportar áudio master -14 LUFS e gerir permissões.',
    contextFr: 'Sequenciador élimine tout échange fragile de fichiers .json locaux : le catalogue Cloud distingue les morceaux Vitrine ouverts à tous, les brouillons de travail et le répertoire officiel du groupe.',
    contextPt: 'O Sequenciador elimina arquivos .json locais frágeis: o catálogo em Nuvem separa a Vitrine aberta a todos, os rascunhos de trabalho e o repertório oficial do grupo.',
    stepsFr: [
      'En accès libre sans compte, écoutez intégralement tous les morceaux de la Vitrine (isShowcase) et composez jusqu’à 30 mesures ; la connexion gratuite offre 2 emplacements Cloud privés.',
      'Ouvrez MENU > Sauvegarder le morceau (ou Mettre à jour) pour publier dans le catalogue de votre groupe ; activez Brouillon (isDraft) tant que le chantier doit rester visible uniquement des Mestres et Éditeurs.',
      'Ouvrez MENU > Tablature / Partition (Exportation Tablature & Audio) pour exporter en ~1–2 s un rendu hors-ligne .wav (-14 LUFS stéréo sans perte) du morceau complet ou d’un cycle du Baque.',
      SHOW_DANCADOR
        ? 'Sauvegardez vos formations types dans A Oficina [O] > Mes Gabarits et publiez le Cloud Bounce vers Organizador (fiches du Varal) et Dançador.'
        : 'Sauvegardez vos formations types dans A Oficina [O] > Mes Gabarits et publiez le Cloud Bounce vers Organizador (fiches élèves du Varal) et Cantador.',
    ],
    stepsPt: [
      'Em acesso livre sem cadastro, ouça na íntegra todas as músicas da Vitrine (isShowcase) e crie até 30 compassos; uma conta gratuita oferece 2 espaços privados na Nuvem.',
      'Abra MENU > Salvar música (ou Atualizar música) para gravar no catálogo do grupo; ative Rascunho (isDraft) enquanto o arranjo dever ficar restrito a Mestres e Editores.',
      'Abra MENU > Tablatura / Partitura (Exportar Partitura & Áudio) para gerar em ~1–2 s um arquivo offline .wav (-14 LUFS estéreo sem perdas) da música completa ou de um ciclo do Baque.',
      SHOW_DANCADOR
        ? 'Salve suas formações favoritas em A Oficina [O] > Meus Modelos e publique o Cloud Bounce para o Organizador (fichas do Varal) e para o Dançador.'
        : 'Salve suas formações favoritas em A Oficina [O] > Meus Modelos e publique o Cloud Bounce para o Organizador (fichas do Varal) e para o Cantador.',
    ],
    tipFr: 'Définissez le morceau d’accueil par défaut de votre groupe via l’étoile du sélecteur de catalogue afin que chaque membre tombe immédiatement sur le chantier du moment.',
    tipPt: 'Defina a música padrão do seu grupo pela estrela no catálogo para que cada integrante abra diretamente o repertório em estudo.',
  },
];
