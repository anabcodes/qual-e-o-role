import { createHash } from 'node:crypto';
import type { Votacao } from './votacoes.js';

/**
 * A página pública da votação (M9), em HTML pronto e sem JavaScript: quem recebe o link vota
 * com um formulário, sem conta e sem o app. O visual segue o design novo (M12): as opções são
 * cédulas, o voto cai numa urna com confete, a escolhida ganha um carimbo e o placar cresce.
 * Tudo em CSS, com a fonte do sistema, para a página não buscar nada fora da api.
 */

/** Uma classe por porcentagem: a largura das barras sem `style` no HTML (a CSP não deixa). */
const LARGURAS = Array.from({ length: 101 }, (_, i) => `.l${String(i)}{--l:${String(i)}%}`).join(
  '',
);

const ESTILO = `
:root{--fundo:#faf8f5;--fundo-2:#f3f0ec;--borda:#ece8e4;--borda-2:#ddd8d2;--texto:#221b3a;
--texto-2:#5e5872;--texto-3:#6b6580;--laranja:#ff5c34;--laranja-claro:#ffe3d8;--laranja-suave:#fff1ea;
--laranja-texto:#c2401c;--amarelo:#ffc21a;--branco:#fff;--erro-claro:#fde4dc;--erro-texto:#7a2a10;
--mola:cubic-bezier(.3,.7,.4,1)}
*{box-sizing:border-box}
body{margin:0;background:var(--fundo);color:var(--texto);font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden}
main{position:relative;max-width:560px;margin:0 auto;padding:16px 16px 40px}
main::before{content:"";position:absolute;left:50%;top:-300px;width:640px;height:640px;margin-left:-320px;border-radius:50%;
background:radial-gradient(circle,rgba(255,183,43,.38) 0%,rgba(255,140,60,.13) 42%,rgba(255,92,52,0) 68%);filter:blur(10px);z-index:-1;animation:respira 14s ease-in-out infinite}
.topo{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0 0 8px}
.marca{display:flex;align-items:center;gap:8px;margin:0;font-weight:800;font-size:15px;letter-spacing:-.01em}
.marca b{color:var(--laranja-texto)}
.relogio{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:var(--branco);border:1px solid var(--borda);font-size:13px;font-weight:600;color:var(--texto-2)}
.capa{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;margin:12px 0 22px}
.urna{overflow:visible}
.capa .cedula{animation:paira 3.2s ease-in-out infinite}
h1{font-size:30px;line-height:1.15;letter-spacing:-.03em;margin:4px 0 0;font-weight:800}
.destaque{position:relative;display:inline-block;color:var(--laranja-texto)}
.destaque svg{position:absolute;left:0;bottom:-6px;width:100%;height:10px}
.destaque path{fill:none;stroke:var(--laranja);stroke-width:3;stroke-linecap:round;stroke-dasharray:160;animation:risco .9s ease-out .3s both}
.sub{color:var(--texto-2);margin:10px 0 0;max-width:420px}
.festa{position:relative;display:flex;align-items:center;gap:14px;margin:0 0 18px;padding:14px 16px;border-radius:20px;background:var(--branco);border:1.5px solid var(--laranja-claro);box-shadow:0 12px 32px rgba(34,27,58,.07);animation:sobe .5s var(--mola) both}
.festa .cedula{animation:cai 1s var(--mola) .25s both}
.festa strong{display:block;font-size:17px}
.festa span{color:var(--texto-2);font-size:14px}
.confete{position:absolute;inset:0;pointer-events:none;overflow:visible}
.confete i{position:absolute;top:10px;width:8px;height:12px;border-radius:2px;opacity:0;animation:confete 1.6s ease-out .45s forwards}
.confete i:nth-child(1){left:8%;background:var(--laranja)}
.confete i:nth-child(2){left:18%;background:var(--amarelo);animation-delay:.5s;width:6px;height:6px;border-radius:50%}
.confete i:nth-child(3){left:28%;background:#ee5c88;animation-delay:.55s}
.confete i:nth-child(4){left:38%;background:#7c6cf0;animation-delay:.48s;width:6px;height:6px;border-radius:50%}
.confete i:nth-child(5){left:48%;background:var(--laranja);animation-delay:.6s}
.confete i:nth-child(6){left:58%;background:#2f7a4d;animation-delay:.52s;width:6px;height:6px;border-radius:50%}
.confete i:nth-child(7){left:68%;background:var(--amarelo);animation-delay:.58s}
.confete i:nth-child(8){left:78%;background:#ee5c88;animation-delay:.47s;width:6px;height:6px;border-radius:50%}
.confete i:nth-child(9){left:88%;background:#7c6cf0;animation-delay:.62s}
.confete i:nth-child(10){left:94%;background:var(--laranja);animation-delay:.5s;width:6px;height:6px;border-radius:50%}
.confete i:nth-child(odd){--gira:-1}
.aviso{background:var(--laranja-suave);border-radius:14px;padding:12px 14px;margin:0 0 16px}
.aviso.erro{background:var(--erro-claro);color:var(--erro-texto)}
ol{list-style:none;margin:0;padding:0;display:grid;gap:14px}
li{position:relative;display:flex;gap:14px;background:var(--branco);border:1px solid var(--borda);border-radius:18px;padding:16px 16px 16px 14px;
box-shadow:0 6px 18px rgba(34,27,58,.05);transition:transform .25s var(--mola),box-shadow .2s;animation:sobe .45s var(--mola) both}
li:nth-child(2){animation-delay:.06s}li:nth-child(3){animation-delay:.12s}li:nth-child(4){animation-delay:.18s}li:nth-child(5){animation-delay:.24s}
li:hover{transform:translateY(-2px) rotate(-.4deg);box-shadow:0 14px 30px rgba(34,27,58,.09)}
li::after{content:"";position:absolute;right:92px;top:12px;bottom:12px;border-right:2px dashed var(--borda)}
li.escolhida{border:2px solid var(--laranja);box-shadow:0 0 0 4px var(--laranja-claro),0 14px 30px rgba(255,92,52,.12)}
.numero{flex:none;width:30px;height:30px;border-radius:50%;border:2px solid var(--texto);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px}
.escolhida .numero{background:var(--laranja);border-color:var(--laranja)}
.corpo{flex:1;min-width:0;padding-right:92px}
.nome{font-weight:800;font-size:18px;line-height:1.2;letter-spacing:-.01em;margin:2px 0 0}
.tipo,.endereco{color:var(--texto-2);font-size:14px;margin:2px 0 0}
.mapa{display:inline-flex;align-items:center;gap:5px;margin-top:8px;font-size:13px;font-weight:600;color:var(--texto);text-decoration:none;border-bottom:1px solid var(--borda-2)}
.mapa:hover{border-color:var(--texto)}
.voto{position:absolute;right:12px;top:50%;width:72px;transform:translateY(-50%);display:flex;flex-direction:column;align-items:center;gap:4px}
button{font:inherit;font-weight:800;border:0;cursor:pointer;color:var(--texto)}
.votar{width:64px;height:64px;border-radius:50%;background:var(--laranja);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font-size:12px;
box-shadow:0 6px 0 #c2401c,0 10px 18px rgba(255,92,52,.3);transition:transform .1s,box-shadow .1s}
.votar:hover svg{animation:balanca .5s ease}
.votar:active{transform:translateY(5px);box-shadow:0 1px 0 #c2401c,0 3px 8px rgba(255,92,52,.3)}
.mudar{width:64px;min-height:44px;border-radius:14px;background:var(--fundo-2);font-size:11px;line-height:1.15;padding:6px 4px;transition:background .15s}
.mudar:hover{background:var(--laranja-claro)}
button:focus-visible,a:focus-visible{outline:3px solid var(--laranja-texto);outline-offset:3px}
.carimbo{display:flex;align-items:center;justify-content:center;width:70px;height:70px;border-radius:50%;border:3px double var(--laranja-texto);color:var(--laranja-texto);
font-size:11px;font-weight:900;text-transform:uppercase;letter-spacing:.06em;line-height:1.1;text-align:center;transform:rotate(-12deg);animation:carimba .45s var(--mola) .2s both}
.placar{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:13px;color:var(--texto-2);font-variant-numeric:tabular-nums}
.barra{flex:1;height:10px;border-radius:999px;background:var(--fundo-2);overflow:hidden}
.barra span{display:block;height:100%;width:var(--l);border-radius:inherit;background:var(--borda-2);animation:enche 1s var(--mola) .3s both}
.escolhida .barra span,.frente .barra span{background:var(--laranja)}
.lider{display:inline-flex;align-items:center;gap:4px;margin-left:6px;padding:2px 8px;border-radius:999px;background:#fff4d6;color:#6b4a00;font-size:12px;font-weight:700;vertical-align:2px}
footer{display:flex;flex-direction:column;gap:6px;color:var(--texto-3);font-size:12px;margin-top:26px}
footer p{margin:0}
.anonima{display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:14px;background:var(--fundo-2);color:var(--texto-2);font-size:13px}
.fechada{filter:grayscale(.6);opacity:.85}
.fechada .cedula{display:none}
@keyframes respira{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.06);opacity:.8}}
@keyframes risco{from{stroke-dashoffset:160}to{stroke-dashoffset:0}}
@keyframes sobe{from{transform:translateY(10px);opacity:0}to{transform:none;opacity:1}}
@keyframes paira{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-5px) rotate(3deg)}}
@keyframes cai{0%{transform:translateY(-16px) rotate(-8deg)}60%{transform:translateY(4px) rotate(0)}100%{transform:translateY(24px)}}
@keyframes confete{0%{opacity:1;transform:translateY(0) rotate(0)}100%{opacity:0;transform:translateY(140px) translateX(calc(var(--gira,1)*24px)) rotate(calc(var(--gira,1)*540deg))}}
@keyframes carimba{0%{opacity:0;transform:rotate(-12deg) scale(2.2)}70%{opacity:1;transform:rotate(-12deg) scale(.92)}100%{opacity:1;transform:rotate(-12deg) scale(1)}}
@keyframes enche{from{width:0}}
@keyframes balanca{0%,100%{transform:rotate(0)}30%{transform:rotate(-14deg)}70%{transform:rotate(10deg)}}
@media (max-width:420px){h1{font-size:26px}li::after{right:84px}.corpo{padding-right:84px}.voto{right:8px}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
${LARGURAS}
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

/* Desenhos da página, em SVG dentro do HTML (sem arquivo de fora). */

const DEGRADES = `<svg width="0" height="0" aria-hidden="true" focusable="false" class="urna"><defs>
<linearGradient id="v-laranja" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF946B"/><stop offset="1" stop-color="#E5431D"/></linearGradient>
<linearGradient id="v-tampa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFB596"/><stop offset="1" stop-color="#FF8F63"/></linearGradient>
</defs></svg>`;

const MARCA = `<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2a8 8 0 0 0-8 8c0 5.8 8 13 8 13s8-7.2 8-13a8 8 0 0 0-8-8z" fill="url(#v-laranja)"/><circle cx="12" cy="10" r="3" fill="#fff"/></svg>`;

const RELOGIO = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;

const CADEADO = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" focusable="false"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;

const PINO = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>`;

const CERTO = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7"/></svg>`;

const COROA = `<svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="#FFC21A" stroke="#B26A00" stroke-width="1.2" stroke-linejoin="round"/></svg>`;

/** A urna com a cédula: na capa a cédula paira; na festa, ela cai pela fenda. */
function urna(tamanho: number, classe = ''): string {
  return `<svg class="urna${classe}" width="${String(tamanho)}" height="${String(tamanho)}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
<ellipse cx="32" cy="60" rx="24" ry="2.6" fill="#221B3A" opacity=".14"/>
<g class="cedula"><rect x="21" y="4" width="22" height="26" rx="3" fill="#fff" stroke="#DDD8D2"/><path d="M26 17l4 4 8-9" fill="none" stroke="#FF5C34" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>
<path d="M10 26h44l-4 8H14z" fill="url(#v-tampa)"/>
<rect x="21" y="27.5" width="22" height="3" rx="1.5" fill="#7A2A10" opacity=".55"/>
<rect x="12" y="33" width="40" height="25" rx="6" fill="url(#v-laranja)"/>
<path d="M19 40h12" stroke="#fff" stroke-opacity=".5" stroke-width="2.4" stroke-linecap="round"/>
<path d="M27 47l4 4 7-8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>
</svg>`;
}

const RISCO = `<svg viewBox="0 0 160 10" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M2 7 C40 2 80 2 158 5"/></svg>`;

function documento(titulo: string, conteudo: string, relogio = ''): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#FAF8F5">
<title>${escapar(titulo)}</title>
<style>${ESTILO}</style>
</head>
<body>
${DEGRADES}
<main>
<header class="topo">
<p class="marca">${MARCA}<span>qual é o <b>rolê</b>?</span></p>
${relogio === '' ? '' : `<span class="relogio">${RELOGIO}${escapar(relogio)}</span>`}
</header>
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
  /** Logo depois do voto: a cédula cai na urna, com confete. */
  acabouDeVotar?: boolean;
}

/** A página da votação: as cédulas com o botão de votar e, depois do voto, o placar. */
export function paginaDaVotacao({
  votacao,
  agora,
  meuVoto,
  placar,
  aviso,
  acabouDeVotar = false,
}: DadosDaPagina): string {
  const total = placar?.reduce((a, b) => a + b, 0) ?? 0;
  const maior = Math.max(0, ...(placar ?? []));
  const lideres = placar?.filter((v) => v === maior && maior > 0).length ?? 0;
  const opcoes = votacao.opcoes
    .map((opcao, i) => {
      const escolhida = meuVoto === i;
      const votos = placar?.[i] ?? 0;
      const naFrente = placar !== undefined && maior > 0 && votos === maior;
      const parte = total > 0 ? Math.round((votos / total) * 100) : 0;
      const classes = [escolhida && 'escolhida', naFrente && 'frente'].filter(Boolean).join(' ');
      const botao = escolhida
        ? '<span class="carimbo">Seu voto</span>'
        : meuVoto === undefined
          ? `<button type="submit" class="votar" name="opcao" value="${String(i)}" aria-label="Votar em ${escapar(opcao.nome)}">${CERTO}Votar</button>`
          : `<button type="submit" class="mudar" name="opcao" value="${String(i)}" aria-label="Mudar o voto para ${escapar(opcao.nome)}">Mudar para esta</button>`;
      return `<li${classes === '' ? '' : ` class="${classes}"`}>
<span class="numero" aria-hidden="true">${String(i + 1)}</span>
<div class="corpo">
<p class="nome">${escapar(opcao.nome)}${naFrente ? `<span class="lider">${COROA}${lideres > 1 ? 'Empate' : 'Na frente'}</span>` : ''}</p>
<p class="tipo">${escapar(opcao.tipo)}</p>
${opcao.endereco === undefined ? '' : `<p class="endereco">${escapar(opcao.endereco)}</p>`}
<a class="mapa" href="${escapar(opcao.mapa)}" target="_blank" rel="noopener noreferrer">${PINO}Ver no Maps</a>
${
  placar === undefined
    ? ''
    : `<div class="placar"><span class="barra" role="img" aria-label="${String(parte)}% dos votos"><span class="l${String(parte)}"></span></span><span>${String(votos)} ${votos === 1 ? 'voto' : 'votos'}</span></div>`
}
</div>
<div class="voto">${botao}</div>
</li>`;
    })
    .join('\n');

  const sub =
    meuVoto === undefined
      ? 'Escolha uma opção e põe na urna. O placar aparece depois do seu voto.'
      : `${String(total)} ${total === 1 ? 'pessoa votou' : 'pessoas votaram'}. Dá para mudar o voto até o fim.`;

  const festa = acabouDeVotar
    ? `<div class="festa" role="status">
<div class="confete" aria-hidden="true">${'<i></i>'.repeat(10)}</div>
${urna(56)}
<p><strong>Voto na urna!</strong><span>Ninguém vê em quem você votou.</span></p>
</div>`
    : '';

  return documento(
    'Bora decidir o rolê?',
    `${festa}<section class="capa">
${acabouDeVotar ? '' : urna(76)}
<h1>Bora decidir o <span class="destaque">rolê?${RISCO}</span></h1>
<p class="sub">${escapar(sub)}</p>
</section>
${aviso === undefined ? '' : `<p class="aviso erro" role="alert">${escapar(aviso)}</p>`}
<form method="post" action="/v/${escapar(votacao.id)}/voto">
<ol>
${opcoes}
</ol>
</form>
<footer>
<p class="anonima">${CADEADO}Votação anônima: ninguém vê quem votou em quê. Ela some 24 horas depois de criada.</p>
${votacao.creditos.map((c) => `<p>${escapar(c)}</p>`).join('\n')}
</footer>`,
    tempoRestante(votacao.terminaEm, agora),
  );
}

/** Páginas de aviso: votação que terminou, que não existe ou pedido inválido. */
export function paginaDeAviso(titulo: string, texto: string): string {
  return documento(
    titulo,
    `<section class="capa">
${urna(76, ' fechada')}
<h1>${escapar(titulo)}</h1>
</section>
<p class="aviso">${escapar(texto)}</p>`,
  );
}
