// Grava respostas REAIS das integrações sem chave para os testes: `npm run gravar -w services/seller`.
// Viator e TomTom entram quando as chaves existirem (P5b). Nada aqui é inventado: é o que a API devolveu.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pasta = fileURLToPath(new URL('../test/gravacoes/', import.meta.url));
mkdirSync(pasta, { recursive: true });

async function gravar(nome: string, url: string, init?: RequestInit): Promise<void> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`${nome}: HTTP ${String(r.status)}`);
  const corpo: unknown = await r.json();
  writeFileSync(
    `${pasta}${nome}.json`,
    `${JSON.stringify({ url: url.replace(/key=[^&]+/, 'key=REMOVIDA'), gravadoEm: new Date().toISOString(), corpo })}\n`,
  );
  console.info(`gravado: ${nome}`);
}

const hoje = new Date();
const d = (dias: number): Date => new Date(hoje.getTime() + dias * 86_400_000);
const bcb = (x: Date): string =>
  `${String(x.getUTCMonth() + 1).padStart(2, '0')}-${String(x.getUTCDate()).padStart(2, '0')}-${String(x.getUTCFullYear())}`;
const ano = hoje.getUTCFullYear();
// Florianópolis, centro.
const [lat, lon] = [-27.5954, -48.548];

await gravar(
  'openmeteo-previsao',
  `https://api.open-meteo.com/v1/forecast?latitude=${String(lat)}&longitude=${String(lon)}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=America%2FSao_Paulo&forecast_days=16`,
);
await gravar(
  'openmeteo-historico',
  `https://archive-api.open-meteo.com/v1/archive?latitude=${String(lat)}&longitude=${String(lon)}&start_date=${String(ano - 5)}-01-01&end_date=${String(ano - 1)}-12-31&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=America%2FSao_Paulo`,
);
await gravar(
  'ptax-usd',
  `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?@moeda='USD'&@dataInicial='${bcb(d(-10))}'&@dataFinalCotacao='${bcb(hoje)}'&$format=json&$select=cotacaoVenda,dataHoraCotacao,tipoBoletim`,
);
await gravar(
  'ibge-municipios-sc',
  'https://servicodados.ibge.gov.br/api/v1/localidades/estados/SC/municipios',
);
await gravar(
  'ibge-metadados-florianopolis',
  'https://servicodados.ibge.gov.br/api/v3/malhas/municipios/4205407/metadados',
);
const perto = `(around:3000,${String(lat)},${String(lon)})`;
const query =
  `[out:json][timeout:80];(` +
  `nwr${perto}["tourism"~"^(attraction|viewpoint|museum|gallery|artwork|zoo|theme_park|aquarium)$"]["name"];` +
  `nwr${perto}["leisure"~"^(park|nature_reserve|garden)$"]["name"];` +
  `nwr${perto}["natural"="beach"]["name"];` +
  `nwr${perto}["historic"~"^(monument|memorial|castle|fort|ruins|church)$"]["name"];` +
  `nwr${perto}["amenity"="place_of_worship"]["historic"]["name"];` +
  `);out center tags;`;
await gravar('overpass-florianopolis', 'https://overpass-api.de/api/interpreter', {
  method: 'POST',
  headers: {
    'content-type': 'application/x-www-form-urlencoded',
    'user-agent': 'roteiro-de-viagens/0.1 (projeto academico; gravacao de testes)',
  },
  body: `data=${encodeURIComponent(query)}`,
});
