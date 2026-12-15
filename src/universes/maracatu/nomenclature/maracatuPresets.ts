/**
 * O Girador - Maracatu Cultural Nomenclature Presets
 */

import { NomenclaturePreset } from '../../../types/nomenclature.types';

export function getPresetNomenclatures(lang: 'fr' | 'pt' = 'fr'): NomenclaturePreset[] {
  const isPt = lang === 'pt';
  return [
    {
      id: 'traditional_baque_virado',
      name: isPt ? 'Baque Virado Tradicional' : 'Baque Virado Traditionnel',
      description: isPt
        ? 'Nomenclatura padrão do Recife (Marcante, Meião, Repique, Caixa, Tarol)'
        : 'Nomenclature standard de Recife (Marcante, Meião, Repique, Caixa, Tarol)',
      style: 'maracatu',
      mapping: {
        alfaia_grave: 'Marcante',
        alfaia_medio: 'Meião',
        alfaia_agudo: 'Repique',
        caixa_baixo: 'Caixa',
        caixa_alto: 'Tarol',
      },
    },
    {
      id: 'candomble_ketu',
      name: isPt ? 'Tradição Candomblé / Tambores' : 'Tradition Candomblé / Tambores',
      description: isPt
        ? 'Nomenclatura ritual dos tambores (Rum, Rumpi, Lé)'
        : 'Nomenclature rituelle des tambours (Rum, Rumpi, Lé)',
      style: 'maracatu',
      mapping: {
        alfaia_grave: 'Rum',
        alfaia_medio: 'Rumpi',
        alfaia_agudo: 'Lé',
        caixa_baixo: 'Caixa',
        caixa_alto: 'Tarol',
        gongue: 'Agogô',
      },
    },
    {
      id: 'universal_function',
      name: isPt ? 'Organológica & Funcional' : 'Organologique & Fonctionnel',
      description: isPt
        ? 'Designação por registro sonoro (Grave, Médio, Agudo)'
        : 'Désignation par registre sonore (Grave, Médium, Aigu)',
      style: 'maracatu',
      mapping: {
        alfaia_grave: 'Alfaia Grave',
        alfaia_medio: isPt ? 'Alfaia Média' : 'Alfaia Médium',
        alfaia_agudo: isPt ? 'Alfaia Aguda' : 'Alfaia Aiguë',
        caixa_baixo: isPt ? 'Caixa Grave' : 'Caisse Basse',
        caixa_alto: isPt ? 'Caixa Aguda' : 'Caisse Haute',
      },
    },
  ];
}

export const PRESET_NOMENCLATURES: NomenclaturePreset[] = getPresetNomenclatures('fr');
