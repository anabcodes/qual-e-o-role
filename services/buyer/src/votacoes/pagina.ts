import { createHash } from 'node:crypto';
import type { Votacao } from './votacoes.js';

/**
 * A página pública da votação (M9), em HTML pronto e sem JavaScript: quem recebe o link vota
 * com um formulário, sem conta e sem o app. O estilo segue o design atual (cores e botões), com
 * a fonte do sistema, para a página não buscar nada fora da api.
 */

const ESTILO = `
:root{--fundo:#f3f5ef;--fundo-2:#e7ece2;--texto:#17302a;--texto-2:#4e615a;--borda:#dce2d6;
--amarelo:#f4c21b;--amarelo-claro:#fff4cc;--verde:#2f7a4d;--verde-claro:#ddebd4;--branco:#fff;
--erro-claro:#fbe3da;--erro-texto:#7a2a10}
*{box-sizing:border-box}
body{margin:0;background:var(--fundo);color:var(--texto);font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:560px;margin:0 auto;padding:24px 16px 40px}
.marca{font-weight:800;font-size:15px;letter-spacing:-.01em;margin:0 0 20px}
.marca span{background:var(--amarelo);border-radius:6px;padding:2px 6px}
h1{font-size:26px;line-height:1.15;letter-spacing:-.02em;margin:0 0 6px}
.sub{color:var(--texto-2);margin:0 0 20px}
.aviso{background:var(--amarelo-claro);border-radius:12px;padding:10px 14px;margin:0 0 16px}
.aviso.erro{background:var(--erro-claro);color:var(--erro-texto)}
ol{list-style:none;margin:0;padding:0;display:grid;gap:12px}
li{background:var(--branco);border:1px solid var(--borda);border-radius:16px;padding:14px 16px}
li.escolhida{border-color:var(--verde);box-shadow:0 0 0 2px var(--verde-claro)}
.nome{font-weight:700;font-size:17px;margin:0}
.tipo,.endereco{color:var(--texto-2);font-size:14px;margin:2px 0 0}
.acoes{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px}
button{font:inherit;font-weight:700;border:0;border-radius:999px;padding:9px 18px;cursor:pointer;background:var(--amarelo);color:var(--texto)}
button:focus-visible,a:focus-visible{outline:3px solid var(--verde);outline-offset:2px}
.seu{font-weight:700;color:var(--verde);font-size:14px}
a{color:var(--texto);font-size:14px}
.placar{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:14px}
progress{flex:1;height:10px;appearance:none;border:0;border-radius:999px;background:var(--fundo-2);overflow:hidden}
progress::-webkit-progress-bar{background:var(--fundo-2)}
progress::-webkit-progress-value{background:var(--verde)}
progress::-moz-progress-bar{background:var(--verde)}
footer{color:var(--texto-2);font-size:13px;margin-top:24px}
footer p{margin:4px 0}
`;

const HASH_DO_ESTILO = createHash('sha256').update(ESTILO).digest('base64');

/** Cabeçalhos de toda página pública: nada de fora, nada de script, fora dos buscadores. */
export const CABECALHOS_DA_PAGINA: Readonly<Record<string, string>> = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'content-security-policy': [
    "default-src 'none'",
    `style-src 'sha256-${HASH_DO_ESTILO}'`,
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ].join('; '),
  'x-robots-tag': 'noindex, nofollow',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

const ENTIDADES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Todo texto que vai para a página passa por aqui. */
export function escapar(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => ENTIDADES[c] ?? c);
}

function documento(titulo: string, conteudo: string): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapar(titulo)}</title>
<style>${ESTILO}</style>
</head>
<body>
<main>
<p class="marca"><span>Qual é o rolê?</span></p>
${conteudo}
</main>
</body>
</html>
`;
}

/** "Termina em 23 h (às 18h40)", no horário de Campo Grande. */
export function tempoRestante(terminaEm: string, agora: Date): string {
  const restam = new Date(terminaEm).getTime() - agora.getTime();
  const minutos = Math.max(1, Math.ceil(restam / 60_000));
  const quanto = minutos >= 60 ? `${String(Math.floor(minutos / 60))} h` : `${String(minutos)} min`;
  const hora = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Campo_Grande',
  })
    .format(new Date(terminaEm))
    .replace(':', 'h');
  return `Termina em ${quanto} (às ${hora}).`;
}

export interface DadosDaPagina {
  votacao: Votacao;
  agora: Date;
  /** A opção que este aparelho escolheu, se já votou. */
  meuVoto?: number;
  /** Só depois de votar: quantos votos cada opção tem. */
  placar?: number[];
  /** Um aviso no topo, como "Esta votação já tem 50 votos." */
  aviso?: string;
}

/** A página da votação: as opções com o botão de votar e, depois do voto, o placar. */
export function paginaDaVotacao({ votacao, agora, meuVoto, placar, aviso }: DadosDaPagina): string {
  const total = placar?.reduce((a, b) => a + b, 0) ?? 0;
  const opcoes = votacao.opcoes
    .map((opcao, i) => {
      const escolhida = meuVoto === i;
      const votos = placar?.[i] ?? 0;
      return `<li${escolhida ? ' class="escolhida"' : ''}>
<p class="nome">${escapar(opcao.nome)}</p>
<p class="tipo">${escapar(opcao.tipo)}</p>
${opcao.endereco === undefined ? '' : `<p class="endereco">${escapar(opcao.endereco)}</p>`}
${
  placar === undefined
    ? ''
    : `<div class="placar"><progress max="${String(Math.max(total, 1))}" value="${String(votos)}">${String(votos)}</progress><span>${String(votos)} ${votos === 1 ? 'voto' : 'votos'}</span></div>`
}
<div class="acoes">
${escolhida ? '<span class="seu">Seu voto</span>' : `<button type="submit" name="opcao" value="${String(i)}" aria-label="${meuVoto === undefined ? 'Votar em' : 'Mudar o voto para'} ${escapar(opcao.nome)}">${meuVoto === undefined ? 'Votar' : 'Mudar para esta'}</button>`}
<a href="${escapar(opcao.mapa)}" target="_blank" rel="noopener noreferrer">Ver no Maps</a>
</div>
</li>`;
    })
    .join('\n');

  const sub =
    meuVoto === undefined
      ? 'Escolha uma opção. O placar aparece depois do seu voto.'
      : `${String(total)} ${total === 1 ? 'pessoa votou' : 'pessoas votaram'}. Dá para mudar o voto até o fim.`;

  return documento(
    'Bora decidir o rolê?',
    `<h1>Bora decidir o rolê?</h1>
<p class="sub">${escapar(sub)} ${escapar(tempoRestante(votacao.terminaEm, agora))}</p>
${aviso === undefined ? '' : `<p class="aviso erro" role="alert">${escapar(aviso)}</p>`}
<form method="post" action="/v/${escapar(votacao.id)}/voto">
<ol>
${opcoes}
</ol>
</form>
<footer>
<p>Votação anônima: ninguém vê quem votou em quê. Ela some 24 horas depois de criada.</p>
${votacao.creditos.map((c) => `<p>${escapar(c)}</p>`).join('\n')}
</footer>`,
  );
}

/** Páginas de aviso: votação que terminou, que não existe ou pedido inválido. */
export function paginaDeAviso(titulo: string, texto: string): string {
  return documento(
    titulo,
    `<h1>${escapar(titulo)}</h1>
<p class="aviso">${escapar(texto)}</p>`,
  );
}
