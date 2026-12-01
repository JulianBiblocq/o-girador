/**
 * Modèle complet bilingue FR/PT-BR d'écriture manuscrite sur feuille vierge (< 105 lignes).
 */
export const renderHandwritingGuideHTML = (lang: 'fr' | 'pt'): string => {
  const isFr = lang === 'fr';
  const title = isFr
    ? 'MODÈLE COMPLET : COMMENT TOUT ÉCRIRE À LA MAIN SUR FEUILLE VIERGE'
    : 'MODELO COMPLETO : COMO ESCREVER TUDO À MÃO NA FOLHA LIVRE';
  const beatWord = isFr ? 'Temps' : 'Tempo';

  return `
    <div style="margin-top: 14px; border: 2px solid #8b2a1a; padding: 10px 12px; background: #fffcf5; font-family: sans-serif; color: #1a1a1a;">
      <div style="font-weight: bold; font-size: 11px; text-transform: uppercase; color: #8b2a1a; margin-bottom: 6px; letter-spacing: 0.5px;">
        ${title}
      </div>

      <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px; font-family: monospace; font-size: 8.5px; background: #fff;">
        <tr style="background: #f5f0e6; font-weight: bold;">
          <td style="width: 65px; border: 1px solid #1a1a1a; padding: 2px 4px;">${isFr ? 'Marge G.' : 'Margem E.'}</td>
          <td colspan="4" style="border: 1px solid #1a1a1a; text-align: center; border-right: 2px solid #000;">${beatWord} 1</td>
          <td colspan="4" style="border: 1px solid #1a1a1a; text-align: center; border-right: 2px solid #000;">${beatWord} 2</td>
          <td colspan="4" style="border: 1px solid #1a1a1a; text-align: center; border-right: 2px solid #000;">${beatWord} 3</td>
          <td colspan="4" style="border: 1px solid #1a1a1a; text-align: center; border-right: 2px solid #000;">${beatWord} 4</td>
          <td style="width: 32px; border: 1px solid #1a1a1a; text-align: center;">Rep.</td>
        </tr>
        <tr>
          <td style="border: 1px solid #1a1a1a; font-weight: bold; background: #eee; padding: 2px 4px;">Mc+Me</td>
          <td style="border: 1px solid #bbb; text-align: center; background: #fff8e8;">D</td>
          <td style="border: 1px solid #bbb; text-align: center;">-</td>
          <td style="border: 1px solid #bbb; text-align: center;">-</td>
          <td style="border: 1px solid #bbb; border-right: 2px solid #000; text-align: center;">-</td>
          <td style="border: 1px solid #bbb; text-align: center;">-</td>
          <td style="border: 1px solid #bbb; text-align: center;">-</td>
          <td style="border: 1px solid #bbb; text-align: center;">-</td>
          <td style="border: 1px solid #bbb; border-right: 2px solid #000; text-align: center;">-</td>
          <td style="border: 1px solid #bbb; text-align: center;">e</td>
          <td style="border: 1px solid #bbb; text-align: center; background: #fff8e8;">D</td>
          <td style="border: 1px solid #bbb; text-align: center;">-</td>
          <td style="border: 1px solid #bbb; border-right: 2px solid #000; text-align: center;">-</td>
          <td style="border: 1px solid #bbb; text-align: center;">e</td>
          <td style="border: 1px solid #bbb; text-align: center; background: #fff8e8;">D</td>
          <td style="border: 1px solid #bbb; text-align: center;">-</td>
          <td style="border: 1px solid #bbb; border-right: 2px solid #000; text-align: center;">-</td>
          <td style="border: 1px solid #1a1a1a; text-align: center; font-weight: bold; background: #fafafa;">×4</td>
        </tr>
        <tr style="color: #666;">
          <td style="border: 1px solid #1a1a1a; font-weight: bold; background: #fdfdfd; padding: 2px 4px; color: #8b2a1a;">↳Rp</td>
          <td colspan="8" style="border: 1px solid #bbb; border-right: 2px solid #000; text-align: center; font-style: italic; background: #fbfbfb;">${isFr ? '(cases vides = hérite de Mc+Me)' : '(casas vazias = herda de Mc+Me)'}</td>
          <td style="border: 1px solid #bbb; text-align: center; background: #ffe6e6; color: #8b2a1a; font-weight: bold;">d</td>
          <td style="border: 1px solid #bbb; text-align: center; background: #ffe6e6; color: #8b2a1a; font-weight: bold;">E</td>
          <td style="border: 1px solid #bbb; text-align: center;">-</td>
          <td style="border: 1px solid #bbb; border-right: 2px solid #000; text-align: center;">-</td>
          <td colspan="4" style="border: 1px solid #bbb; border-right: 2px solid #000; text-align: center; font-style: italic; background: #fbfbfb;">${isFr ? '(hérite)' : '(herda)'}</td>
          <td style="border: 1px solid #1a1a1a; text-align: center;"></td>
        </tr>
        <tr>
          <td style="border: 1px solid #1a1a1a; font-weight: bold; background: #eee; padding: 2px 4px;">Cx</td>
          <td style="border: 1px solid #bbb; text-align: center;">D/E</td>
          <td style="border: 1px solid #bbb; text-align: center;">D</td>
          <td style="border: 1px solid #bbb; text-align: center;">e</td>
          <td style="border: 1px solid #bbb; border-right: 2px solid #000; text-align: center;">D</td>
          <td style="border: 1px solid #bbb; text-align: center;">D</td>
          <td style="border: 1px solid #bbb; text-align: center;">e</td>
          <td style="border: 1px solid #bbb; text-align: center;">D</td>
          <td style="border: 1px solid #bbb; border-right: 2px solid #000; text-align: center;">e</td>
          <td colspan="8" style="border: 1px solid #bbb; border-right: 2px solid #000; text-align: center; font-weight: bold; color: #999; background: #f0f0f0;">${isFr ? '|| (fin / coupure nette)' : '|| (fim / corte imediato)'}</td>
          <td style="border: 1px solid #1a1a1a; text-align: center;"></td>
        </tr>
        <tr>
          <td style="border: 1px solid #1a1a1a; font-weight: bold; background: #eee; padding: 2px 4px;">Gg</td>
          <td colspan="16" style="border: 1px solid #bbb; border-right: 2px solid #000; text-align: center; font-weight: bold; letter-spacing: 4px; background: #fffbe6; color: #8b2a1a;">B A S E</td>
          <td style="border: 1px solid #1a1a1a; text-align: center;"></td>
        </tr>
      </table>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 8px; line-height: 1.35;">
        <div>
          <div><strong>1. ${isFr ? "Liaisons d'instruments :" : 'Vínculos de instrumentos :'}</strong> ${isFr ? 'Écrire' : 'Escrever'} <code>Al</code> (${isFr ? 'lie toutes les alfaias' : 'une todas as alfaias'}), <code>Mc+Me</code>, <code>Cx+Tr</code>, <code>Ab+Mi</code> ${isFr ? 'dans la marge gauche ou tracer une accolade' : 'na margem esquerda ou traçar uma chave'} <code>{ Al</code>.</div>
          <div><strong>2. ${isFr ? 'Sous-ligne de variation :' : 'Sublinha de variação :'}</strong> ${isFr ? 'Écrire' : 'Escrever'} <code>↳Rp</code> ${isFr ? 'ou' : 'ou'} <code>↳Me/Rp</code>. ${isFr ? 'Remplir <em>uniquement les cases qui changent</em> : les cases vides copient la ligne maîtresse.' : 'Preencher <em>apenas as casas que mudam</em>: casas vazias copiam a linha mestra.'}</div>
          <div><strong>3. ${isFr ? 'Coups doubles (Ra) :' : 'Toques duplos (Rá) :'}</strong> ${isFr ? 'Écrire' : 'Escrever'} <code>D/E</code> ${isFr ? 'ou' : 'ou'} <code>d/I</code> ${isFr ? 'dans le même carreau pour deux frappes rapides scindées.' : 'na mesma casa para dois golpes rápidos divididos.'}</div>
        </div>
        <div>
          <div><strong>4. ${isFr ? 'Barres de temps & Arrêt :' : 'Barras de tempo & Corte :'}</strong> ${isFr ? 'Tracer une barre' : 'Traçar uma barra'} <code>|</code> ${isFr ? 'entre les temps, et une double barre' : 'entre os tempos, e barra dupla'} <code>||</code> ${isFr ? 'pour couper le motif (carreaux suivants ignorés).' : 'para encerrar o padrão (casas seguintes ignoradas).'}</div>
          <div><strong>5. ${isFr ? 'Mot-clé "Base" ou "Idem" :' : 'Palavra-chave "Base" ou "Idem" :'}</strong> ${isFr ? 'Écrire' : 'Escrever'} <code>Base</code> ${isFr ? 'en travers des carreaux pour reprendre le motif étalon sans tout redessiner.' : 'atravessado nas casas para repetir o padrão base sem redesenhar.'}</div>
          <div><strong>6. ${isFr ? 'Séquence & Conducteur en bas :' : 'Sequência & Condutor abaixo :'}</strong> ${isFr ? 'Écrire' : 'Escrever'} <code>Luanda x4 | ${isFr ? 'Partie 1' : 'Parte 1'} x2</code> ${isFr ? 'ou' : 'ou'} <code>||: A | B :|| x2</code> ${isFr ? 'directement au stylo.' : 'diretamente à caneta.'}</div>
        </div>
      </div>
    </div>
  `;
};
