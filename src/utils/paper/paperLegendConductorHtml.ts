/**
 * Module HTML 2 : Syntaxe complète bilingue FR/PT-BR du conducteur, Coda, dé carré ⊡ et 5 Règles d'Or (< 100 lignes).
 */
export const renderLegendConductorHTML = (lang: 'fr' | 'pt'): string => {
  const isFr = lang === 'fr';

  return `
    <div style="font-family: sans-serif; color: #1a1a1a; font-size: 10pt; line-height: 1.35;">
      <div style="font-weight: bold; font-size: 12pt; text-transform: uppercase; color: #8b2a1a; border-bottom: 2px solid #8b2a1a; padding-bottom: 2px; margin-bottom: 6px;">
        3. ${isFr ? 'SYNTAXE DU CONDUCTEUR (SÉQUENCE & ARRANGEMENT)' : 'SINTAXE DO CONDUTOR (SEQUÊNCIA & ARRANJO)'}
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 9.5pt; margin-bottom: 8px;">
        <div style="background: #fafafa; border: 1px solid #ccc; padding: 6px 8px;">
          <div><strong>• ${isFr ? 'Multiplicateurs & Plages :' : 'Multiplicadores & Intervalos :'}</strong> <code>Luanda x4</code> ${isFr ? 'ou' : 'ou'} <code>m. 3-9</code>.</div>
          <div style="margin-top: 2px;"><strong>• ${isFr ? 'Reprises :' : 'Repetições :'}</strong> <code>||: A | B :|| x2</code> (${isFr ? 'répète 2 fois le bloc' : 'repete 2 vezes o bloco'}).</div>
          <div style="margin-top: 2px;"><strong>• ${isFr ? 'Boîtes 1re et 2e fois (1ª / 2ª Volta) :' : 'Caixas de 1ª e 2ª vez (1ª / 2ª Volta) :'}</strong></div>
          <div style="padding-left: 6px; font-family: monospace; color: #8b2a1a; font-size: 9pt;">
            ||: Luanda x3 | [1. Trovão :|| [2. Fim Martelo ||
          </div>
          <div style="padding-left: 6px; color: #555; font-size: 8.5pt;">${isFr ? '1er tour joue Trovão, 2e tour saute à Fim Martelo.' : '1ª volta toca Trovão, 2ª volta salta para Fim Martelo.'}</div>
          <div style="margin-top: 2px;"><strong>• ${isFr ? 'Coda (+) & Renvois (D.C. / D.S.) :' : 'Coda (+) & Retornos (D.C. / D.S.) :'}</strong></div>
          <div style="padding-left: 6px; color: #333; font-size: 8.5pt;">
            - <strong>D.C.</strong> = Da Capo │ <strong>D.S.</strong> = Dal Segno (Segno).<br/>
            - <strong>To Coda</strong> = ${isFr ? 'Au 2e passage, saute au bloc' : 'Na 2ª passagem, salta para o bloco'} <strong>Coda</strong>.
          </div>
        </div>
        <div style="background: #fafafa; border: 1px solid #ccc; padding: 6px 8px;">
          <div><strong>• ${isFr ? 'Dé carré ⊡ & Variations à la volée :' : 'Dado ⊡ & Variações dinâmicas :'}</strong></div>
          <div style="padding-left: 6px; color: #333; font-size: 8.5pt;">
            - <code>| Luanda x3 |</code> = ${isFr ? 'Joue la base pure.' : 'Toca a base pura.'}<br/>
            - <code>| Luanda x3 ⊡ |</code> ${isFr ? 'ou' : 'ou'} <code>+ Var</code> = ${isFr ? 'Active le tirage aléatoire des variations.' : 'Ativa o sorteio de variações.'}<br/>
            - <code>| Luanda(v2) |</code> = ${isFr ? 'Force la variation v2 sur cette mesure précise.' : 'Força a variação v2 neste compasso exato.'}<br/>
            - <code>Igarassu + Var (Cx, Rp) x8</code> = ${isFr ? 'Variations ciblées sur certains pupitres.' : 'Variações direcionadas a certos naipes.'}
          </div>
          <div style="margin-top: 3px;"><strong>• ${isFr ? 'Crochets de Sections & Macros :' : 'Colchetes de Seções & Macros :'}</strong> <code>${isFr ? 'Partie 1' : 'Parte 1'} [ Luanda x3 | Trovão ] x2</code>.</div>
          <div style="margin-top: 2px;"><strong>• ${isFr ? 'Tempo & Rampes :' : 'Andamento & Rampas :'}</strong> <code>= 110 &rarr; 120</code> (${isFr ? 'accélération' : 'aceleração'}), <code>= 120 &rarr; 90</code> (${isFr ? 'ralenti' : 'desaceleração'}).</div>
        </div>
      </div>

      <div style="border: 2px solid #8b2a1a; background: #fffcf5; padding: 6px 10px; margin-top: 4px;">
        <div style="font-weight: bold; font-size: 11pt; text-transform: uppercase; color: #8b2a1a; margin-bottom: 4px;">
          ${isFr ? 'LES 5 RÈGLES D’OR POUR UN SCAN PHOTO SANS DOUTE' : 'AS 5 REGRAS DE OURO PARA UM SCAN PERFEITO'}
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 8.5pt; line-height: 1.3;">
          <div>
            <div><strong>1. ${isFr ? 'MAJUSCULES BÂTONS :' : 'MAIÚSCULAS BASTÃO :'}</strong> ${isFr ? 'Noms de motifs/sections toujours en lettres capitales bien droites.' : 'Nomes de padrões e seções sempre em letras de forma bem retas.'}</div>
            <div><strong>2. ${isFr ? 'Double barre du "I" (Bacalhau) :' : 'Barra dupla do "I" (Bacalhau) :'}</strong> ${isFr ? 'Toujours tracer les deux barres horizontales haut et bas sur le' : 'Sempre traçar as duas barras horizontais no'} <code>I</code> ${isFr ? 'pour ne jamais le confondre avec' : 'para não confundir com'} <code>|</code>.</div>
            <div><strong>3. ${isFr ? 'Croisement franc du "t" (Mineiro) :' : 'Corte nítido do "t" (Mineiro) :'}</strong> ${isFr ? 'Bien croiser la barre horizontale du' : 'Cruzar bem o traço horizontal do'} <code>t</code> ${isFr ? 'des deux côtés.' : 'dos dois lados.'}</div>
          </div>
          <div>
            <div><strong>4. ${isFr ? 'Fermeture des mesures :' : 'Fechamento dos compassos :'}</strong> ${isFr ? 'Toujours borner le motif par une barre' : 'Sempre fechar o padrão com'} <code>|</code> ${isFr ? 'ou double barre' : 'ou barra dupla'} <code>||</code>.</div>
            <div><strong>5. ${isFr ? 'Slash "/" pour doubles coups :' : 'Barra "/" para toques duplos :'}</strong> ${isFr ? 'Écrire' : 'Escrever'} <code>d/I</code> ${isFr ? 'ou' : 'ou'} <code>D/E</code> ${isFr ? 'avec un slash oblique. Pas de barre verticale dans un carreau.' : 'com barra inclinada. Nunca usar barra vertical dentro de uma casa.'}</div>
          </div>
        </div>
      </div>
    </div>
  `;
};
