import type { ElementoOsm } from '../integracoes/overpass.js';
import type { Atracao, Ponto } from '../banco/repositorio.js';
import { distanciaKm, normalizarNome } from './geo.js';

const COM_INGRESSO = new Set(['museum', 'gallery', 'zoo', 'theme_park', 'aquarium']);

const TIPOS: Record<string, string> = {
  attraction: 'atração',
  viewpoint: 'mirante',
  museum: 'museu',
  gallery: 'galeria',
  artwork: 'obra de arte',
  zoo: 'zoológico',
  theme_park: 'parque temático',
  aquarium: 'aquário',
  park: 'parque',
  nature_reserve: 'reserva natural',
  garden: 'jardim',
  beach: 'praia',
  monument: 'monumento',
  memorial: 'memorial',
  castle: 'castelo',
  fort: 'forte',
  ruins: 'ruínas',
  church: 'igreja',
  place_of_worship: 'templo',
};

/** Converte um elemento do OSM em ponto do roteiro, ou null se faltar nome ou localização. */
export function pontoDoOsm(elemento: ElementoOsm, cidadeId: string, agora: string): Ponto | null {
  const t = elemento.tags;
  const lat = elemento.lat ?? elemento.center?.lat;
  const lon = elemento.lon ?? elemento.center?.lon;
  const nome = t.name;
  if (!nome || lat === undefined || lon === undefined) return null;

  const chave = t.tourism ?? t.leisure ?? t.natural ?? t.historic ?? t.amenity ?? '';
  // Com ingresso: museus e afins, a menos que o OSM diga fee=no; os demais, só com fee=yes.
  const pago = COM_INGRESSO.has(chave) ? t.fee !== 'no' : t.fee === 'yes';
  return {
    id: `osm:${cidadeId}:${elemento.type}/${String(elemento.id)}`,
    cidadeId,
    nome,
    tipo: TIPOS[chave] ?? 'ponto turístico',
    etiqueta: pago ? 'site-oficial' : 'gratuito',
    lat,
    lon,
    horario: t.opening_hours ?? null,
    site: t.website ?? t['contact:website'] ?? null,
    bairro: t['addr:suburb'] ?? null,
    atualizadoEm: agora,
  };
}

/** Raio para considerar o mesmo lugar em fontes diferentes. */
export const RAIO_DUPLICIDADE_KM = 0.3;

/** Tira os pontos que já existem como atração da Viator (mesmo nome e perto): vale a Viator. */
export function semDuplicarViator(pontos: Ponto[], atracoes: Atracao[]): Ponto[] {
  return pontos.filter(
    (p) =>
      !atracoes.some(
        (a) =>
          normalizarNome(a.nome) === normalizarNome(p.nome) &&
          (a.lat === null ||
            a.lon === null ||
            distanciaKm({ lat: a.lat, lon: a.lon }, p) <= RAIO_DUPLICIDADE_KM),
      ),
  );
}
