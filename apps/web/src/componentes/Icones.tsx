import type { ReactNode } from 'react';

interface PropsDoIcone {
  tamanho?: number;
  cor?: string;
  espessura?: number;
}

function Icone({
  tamanho = 20,
  cor = 'currentColor',
  espessura = 2,
  children,
}: PropsDoIcone & { children: ReactNode }) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke={cor}
      strokeWidth={espessura}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const IconeEstrela = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M12 3l2.2 5.6L20 9.3l-4.4 3.9 1.3 5.8L12 16l-4.9 3 1.3-5.8L4 9.3l5.8-.7z" />
  </Icone>
);
/** Minhas conversas (M8): o botão que abre a lista no celular. */
export const IconeConversas = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
  </Icone>
);
export const IconeGuardaChuva = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M3 12a9 9 0 0 1 18 0zM12 12v7a2 2 0 0 0 4 0M12 3v0" />
  </Icone>
);
/** Mostrar ou esconder a senha. */
export const IconeOlho = ({ fechado = false, ...p }: PropsDoIcone & { fechado?: boolean }) => (
  <Icone {...p}>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {fechado && <path d="M4 4l16 16" />}
  </Icone>
);
/** Copiar o link: duas folhas. */
export const IconeCopiar = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M9 9h11v11H9zM5 15H4V4h11v1" />
  </Icone>
);
export const IconeMais = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icone>
);
export const IconeLixeira = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </Icone>
);
export const IconeAjustes = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </Icone>
);
export const IconeSemLocal = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" />
    <path d="M4 4l16 16" />
  </Icone>
);
export const IconeEnviar = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Icone>
);
export const IconeFechar = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icone>
);
export const IconeVoltar = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M15 6l-6 6 6 6" />
  </Icone>
);
export const IconeRelogio = (p: PropsDoIcone) => (
  <Icone {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Icone>
);
export const IconeNuvem = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M7 18a5 5 0 1 1 .8-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z" />
    <path d="M9 21l1-2M13 21l1-2" />
  </Icone>
);
export const IconeAlerta = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M12 3l10 18H2z" />
    <path d="M12 10v5M12 18v.5" />
  </Icone>
);
export const IconeCadeado = (p: PropsDoIcone) => (
  <Icone {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Icone>
);
export const IconeMapa = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" />
    <path d="M9 4v14M15 6v14" />
  </Icone>
);
export const IconeMira = (p: PropsDoIcone) => (
  <Icone {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
  </Icone>
);
export const IconeBusca = (p: PropsDoIcone) => (
  <Icone {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-4-4M8 11h6" />
  </Icone>
);
export const IconeSemConexao = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0M12 19h.01M3 3l18 18" />
  </Icone>
);
export const IconeTentarDeNovo = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4" />
  </Icone>
);
export const IconeCerto = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M5 12l5 5 9-10" />
  </Icone>
);

/*
 * Ilustrações do design novo (dez/2026): categorias, dado, logo e pino, com volume e sombra.
 * Os degradês ficam num só <svg> escondido (`Degrades`), desenhado uma vez no App.
 */
export function Degrades() {
  return (
    <svg width="0" height="0" className="degrades" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="r-tigela" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FF8F63" />
          <stop offset="1" stopColor="#D9401C" />
        </linearGradient>
        <linearGradient id="r-borda" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FFD9C4" />
          <stop offset="1" stopColor="#FFB596" />
        </linearGradient>
        <linearGradient id="r-madeira" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#D9A06B" />
          <stop offset="1" stopColor="#8A5A33" />
        </linearGradient>
        <radialGradient id="r-bola" cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#FFE9A6" />
          <stop offset="0.45" stopColor="#FFB72B" />
          <stop offset="1" stopColor="#D98200" />
        </radialGradient>
        <linearGradient id="r-ingresso" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFC0D4" />
          <stop offset="1" stopColor="#EE5C88" />
        </linearGradient>
        <radialGradient id="r-ipe" cx="0.4" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#FFEC9A" />
          <stop offset="0.6" stopColor="#FFC21A" />
          <stop offset="1" stopColor="#E09A00" />
        </radialGradient>
        <linearGradient id="r-tronco" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#9A6A45" />
          <stop offset="1" stopColor="#5E3D26" />
        </linearGradient>
        <radialGradient id="r-lua" cx="0.3" cy="0.35" r="0.8">
          <stop offset="0" stopColor="#FFF6D6" />
          <stop offset="0.6" stopColor="#FFD36B" />
          <stop offset="1" stopColor="#F0A92A" />
        </radialGradient>
        <radialGradient id="r-balao" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#FFC6D8" />
          <stop offset="0.55" stopColor="#F2668F" />
          <stop offset="1" stopColor="#B83A62" />
        </radialGradient>
        <linearGradient id="r-dado" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FF946B" />
          <stop offset="1" stopColor="#E5431D" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function Ilustracao({ tamanho = 28, children }: { tamanho?: number; children: ReactNode }) {
  return (
    <svg
      className="ilustracao"
      width={tamanho}
      height={tamanho}
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const IlustraComer = () => (
  <Ilustracao>
    <ellipse cx="16" cy="28.6" rx="9" ry="1.6" fill="#221B3A" opacity="0.16" />
    <path d="M3.5 14.5h25c0 6.8-5.6 12-12.5 12S3.5 21.3 3.5 14.5z" fill="url(#r-tigela)" />
    <ellipse cx="16" cy="14.5" rx="12.5" ry="3.2" fill="url(#r-borda)" />
    <ellipse cx="16" cy="14.7" rx="10.6" ry="2.2" fill="#F4B04E" />
    <path
      d="M8.5 14.6c1.5-1 3 1 4.5 0s3 1 4.5 0 3 1 4.5 0"
      stroke="#FFE8A8"
      strokeWidth="1.1"
      fill="none"
      strokeLinecap="round"
    />
    <path
      d="M18 14L24.5 3.2M20.5 14.4L27.5 5.2"
      stroke="url(#r-madeira)"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <path
      d="M7 18.5c1.2 2.6 3.6 4.4 6.4 5"
      stroke="#FFFFFF"
      strokeOpacity="0.35"
      strokeWidth="1.6"
      fill="none"
      strokeLinecap="round"
    />
  </Ilustracao>
);
export const IlustraEsporte = () => (
  <Ilustracao>
    <ellipse cx="16" cy="28.8" rx="8" ry="1.5" fill="#221B3A" opacity="0.16" />
    <circle cx="16" cy="15" r="11.5" fill="url(#r-bola)" />
    <path
      d="M4.8 13.2c5.6 2.6 16.4 2.4 22.4-.6M16 3.5c-3.6 4.6-3.6 18.4 0 23M20.5 4.6c2 5 2 15.6-.6 21"
      stroke="#B26A00"
      strokeOpacity="0.55"
      strokeWidth="1.2"
      fill="none"
      strokeLinecap="round"
    />
    <ellipse
      cx="11.5"
      cy="8.8"
      rx="3.6"
      ry="2"
      transform="rotate(-30 11.5 8.8)"
      fill="#FFFFFF"
      opacity="0.55"
    />
  </Ilustracao>
);
export const IlustraCultura = () => (
  <Ilustracao>
    <ellipse cx="16" cy="28.6" rx="10" ry="1.5" fill="#221B3A" opacity="0.14" />
    <g transform="rotate(-14 16 16)">
      <path
        d="M6.5 8.5h19a2.5 2.5 0 0 1 2.5 2.5v2.6a2.6 2.6 0 0 0 0 5.2v2.7a2.5 2.5 0 0 1-2.5 2.5h-19A2.5 2.5 0 0 1 4 21.5v-2.7a2.6 2.6 0 0 0 0-5.2V11a2.5 2.5 0 0 1 2.5-2.5z"
        fill="url(#r-ingresso)"
      />
      <path
        d="M20 10.5v11"
        stroke="#FFFFFF"
        strokeOpacity="0.75"
        strokeWidth="1.3"
        strokeDasharray="1.6 1.8"
        strokeLinecap="round"
      />
      <path
        d="M12 12.6l1.1 2.3 2.5.3-1.8 1.7.5 2.5-2.3-1.2-2.3 1.2.5-2.5-1.8-1.7 2.5-.3z"
        fill="#FFFFFF"
        opacity="0.9"
      />
      <path
        d="M7 10.5h9"
        stroke="#FFFFFF"
        strokeOpacity="0.45"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </g>
  </Ilustracao>
);
export const IlustraArLivre = () => (
  <Ilustracao>
    <ellipse cx="16" cy="28.8" rx="9" ry="1.5" fill="#221B3A" opacity="0.16" />
    <path
      d="M15 28c.6-4 .4-8-1-11M15.6 21c1.6-1.6 3.4-2.4 5-2.6"
      stroke="url(#r-tronco)"
      strokeWidth="2"
      fill="none"
      strokeLinecap="round"
    />
    <circle cx="10" cy="13" r="5.5" fill="url(#r-ipe)" />
    <circle cx="21.5" cy="12" r="6" fill="url(#r-ipe)" />
    <circle cx="15.5" cy="8" r="6" fill="url(#r-ipe)" />
    <circle cx="16" cy="15" r="5" fill="url(#r-ipe)" />
    <circle cx="13.5" cy="5.8" r="1.8" fill="#FFFFFF" opacity="0.5" />
    <circle cx="25" cy="22" r="1.1" fill="#FFC21A" />
    <circle cx="7" cy="24" r="0.9" fill="#FFC21A" />
  </Ilustracao>
);
export const IlustraNoite = () => (
  <Ilustracao>
    <circle cx="15" cy="15" r="12" fill="#B9A8FF" opacity="0.22" />
    <path d="M19 4.5a11 11 0 1 0 8 17.5A9.2 9.2 0 0 1 19 4.5z" fill="url(#r-lua)" />
    <circle cx="11" cy="17" r="1.4" fill="#E8A21E" opacity="0.45" />
    <circle cx="14" cy="22" r="1" fill="#E8A21E" opacity="0.4" />
    <path d="M25.5 4l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="#FFC94A" />
    <path
      d="M8.5 10a9 9 0 0 1 4-4"
      stroke="#FFFFFF"
      strokeOpacity="0.6"
      strokeWidth="1.4"
      fill="none"
      strokeLinecap="round"
    />
  </Ilustracao>
);
export const IlustraCriancas = () => (
  <Ilustracao>
    <ellipse cx="16" cy="29" rx="5" ry="1.2" fill="#221B3A" opacity="0.14" />
    <path
      d="M15.5 22.5c-2 2.2 2.2 3.4 0 6"
      stroke="#8E87A6"
      strokeWidth="1"
      fill="none"
      strokeLinecap="round"
    />
    <ellipse cx="15.5" cy="12.5" rx="9" ry="10" fill="url(#r-balao)" />
    <path d="M14 22.2h3l-1.5 1.8z" fill="#B83A62" />
    <ellipse
      cx="11.5"
      cy="8"
      rx="2.6"
      ry="3.8"
      transform="rotate(-25 11.5 8)"
      fill="#FFFFFF"
      opacity="0.5"
    />
  </Ilustracao>
);

/** As faces do dado: que pontos aparecem em cada número. */
const FACES: Record<number, readonly string[]> = {
  1: ['c'],
  2: ['tl', 'br'],
  3: ['tl', 'c', 'br'],
  4: ['tl', 'tr', 'bl', 'br'],
  5: ['tl', 'tr', 'c', 'bl', 'br'],
  6: ['tl', 'tr', 'ml', 'mr', 'bl', 'br'],
};
const PONTOS: [string, number, number][] = [
  ['tl', 9.8, 9.3],
  ['tr', 20.2, 9.3],
  ['ml', 9.8, 14.5],
  ['c', 15, 14.5],
  ['mr', 20.2, 14.5],
  ['bl', 9.8, 19.7],
  ['br', 20.2, 19.7],
];

/** O dado do "Me surpreenda", com a face pedida. */
export function IlustraDado({ face }: { face: number }) {
  const visiveis = FACES[face] ?? FACES[5] ?? [];
  return (
    <Ilustracao>
      <ellipse cx="16.5" cy="29.5" rx="10" ry="1.6" fill="#221B3A" opacity="0.18" />
      <rect x="5" y="6" width="22" height="22" rx="6.5" fill="#B9371A" />
      <rect x="4" y="3.5" width="22" height="22" rx="6.5" fill="url(#r-dado)" />
      <path
        d="M8.5 6.8h9"
        stroke="#FFFFFF"
        strokeOpacity="0.45"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {PONTOS.map(([nome, cx, cy]) => (
        <circle
          key={nome}
          cx={cx}
          cy={cy}
          r="2"
          fill="#FFFFFF"
          opacity={visiveis.includes(nome) ? 1 : 0}
        />
      ))}
    </Ilustracao>
  );
}

/**
 * A urna da votação (M13), no estilo das categorias e do dado: a caixa com degradê, a tampa clara
 * e uma cédula com o ✓ entrando pela fenda. Com a votação aberta, a cédula cai na urna (CSS).
 */
export const IlustraUrna = ({ tamanho = 40 }: { tamanho?: number }) => (
  <Ilustracao tamanho={tamanho}>
    <ellipse cx="16" cy="29.3" rx="10.5" ry="1.6" fill="#221B3A" opacity="0.18" />
    <g className="urna-cedula">
      <rect
        x="10.6"
        y="1.6"
        width="10"
        height="12.5"
        rx="1.6"
        fill="#FFFFFF"
        stroke="#F4C9B6"
        strokeWidth="0.8"
        transform="rotate(-7 15.6 8)"
      />
      <path
        d="M12.9 7.4l2 2 3.6-4.1"
        stroke="#FF5C34"
        strokeWidth="1.7"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="rotate(-7 15.6 8)"
      />
    </g>
    <rect x="5" y="14" width="23" height="14" rx="3.2" fill="#B9371A" />
    <rect x="4" y="12.5" width="22.5" height="14.5" rx="3.2" fill="url(#r-dado)" />
    <rect x="3" y="10" width="24.5" height="4.6" rx="2" fill="url(#r-borda)" />
    <rect x="9.6" y="11.5" width="11" height="1.6" rx="0.8" fill="#8A2A12" />
    <rect x="10.5" y="19" width="9.5" height="2.2" rx="1.1" fill="#FFFFFF" opacity="0.4" />
    <path
      d="M7.2 16.6v6.4"
      stroke="#FFFFFF"
      strokeOpacity="0.4"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </Ilustracao>
);

/** O pino laranja com brilho (pílula da localização), que pula quando o mouse passa. */
export function IlustraPino() {
  return (
    <svg
      className="pino-ilustrado"
      width="24"
      height="28"
      viewBox="0 0 24 28"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse
        className="pino-sombra"
        cx="12"
        cy="25.6"
        rx="4.6"
        ry="1.3"
        fill="#221B3A"
        opacity="0.2"
      />
      <g className="pino">
        <path
          d="M12 2a8.4 8.4 0 0 0-8.4 8.4c0 6 8.4 15 8.4 15s8.4-9 8.4-15A8.4 8.4 0 0 0 12 2z"
          fill="url(#r-dado)"
        />
        <circle cx="12" cy="10.4" r="3.1" fill="#FFFFFF" />
        <path
          d="M6.8 7.4a6 6 0 0 1 3-3.1"
          stroke="#FFFFFF"
          strokeOpacity="0.7"
          strokeWidth="1.6"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

/** A marca: um mapa dobrado com a rota e a gota caindo (cai e anda quando o mouse passa). */
export function IlustraMarca({ tamanho = 44 }: { tamanho?: number }) {
  return (
    <svg
      className="marca"
      width={tamanho}
      height={(tamanho * 40) / 44}
      viewBox="0 0 44 40"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="22" cy="37.6" rx="19" ry="1.6" fill="#221B3A" opacity="0.14" />
      <path d="M3 13l12-3v24l-12 3z" fill="#FFFFFF" />
      <path d="M15 10l13 3v24l-13-3z" fill="#EFEAE3" />
      <path d="M28 13l12-3v24l-12 3z" fill="#FFFFFF" />
      <path
        d="M3 13l12-3 13 3 12-3v24l-12 3-13-3-12 3z"
        fill="none"
        stroke="#D3CDC5"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <path
        d="M3 25l12-3 13 5 12-4"
        stroke="#FFD2BF"
        strokeWidth="2.2"
        fill="none"
        strokeLinejoin="round"
      />
      <ellipse cx="34" cy="29.5" rx="3.6" ry="2.4" fill="#FFE3A3" />
      <path
        className="marca-rota"
        d="M7 32c4-2.5 8-1 11.5-5.5"
        stroke="#FF5C34"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
        strokeDasharray="1.6 2.4"
      />
      <ellipse
        className="marca-sombra"
        cx="22"
        cy="24.2"
        rx="3.4"
        ry="1.1"
        fill="#221B3A"
        opacity="0.25"
      />
      <g className="marca-gota">
        <path
          d="M22 3a7.2 7.2 0 0 0-7.2 7.2c0 5.2 7.2 13.3 7.2 13.3s7.2-8.1 7.2-13.3A7.2 7.2 0 0 0 22 3z"
          fill="url(#r-dado)"
        />
        <circle cx="22" cy="10.2" r="2.7" fill="#FFFFFF" />
        <path
          d="M17.6 7.6a5 5 0 0 1 2.6-2.6"
          stroke="#FFFFFF"
          strokeOpacity="0.7"
          strokeWidth="1.4"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

export const IconeDescer = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M6 9l6 6 6-6" />
  </Icone>
);

/* Ícones do tempo (Clima e céu), no estilo das ilustrações: cheios e com cor. */
function IconeDoCeu({ children, tamanho = 22 }: { children: ReactNode; tamanho?: number }) {
  return (
    <svg
      className="icone-do-ceu"
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}
const NUVEM = 'M7.5 18.5a4.2 4.2 0 0 1-.6-8.4 5.6 5.6 0 0 1 10.8 1.2 3.6 3.6 0 0 1-.3 7.2z';
const Sol = ({ cx = 12, cy = 12, r = 4.2 }: { cx?: number; cy?: number; r?: number }) => (
  <g>
    <g stroke="#FFB72B" strokeWidth="1.8" strokeLinecap="round">
      {[0, 45, 90, 135, 180, 225, 270, 315].map((g) => (
        <path
          key={g}
          d={`M${String(cx)} ${String(cy - r - 2.2)}v-1.6`}
          transform={`rotate(${String(g)} ${String(cx)} ${String(cy)})`}
        />
      ))}
    </g>
    <circle cx={cx} cy={cy} r={r} fill="url(#r-bola)" />
  </g>
);
const LuaPequena = ({ x = 0, y = 0 }: { x?: number; y?: number }) => (
  <path
    transform={`translate(${String(x)} ${String(y)})`}
    d="M14 3.5a7.5 7.5 0 1 0 6.5 11.2A6.2 6.2 0 0 1 14 3.5z"
    fill="url(#r-lua)"
  />
);
export const CeuSol = () => (
  <IconeDoCeu>
    <Sol />
  </IconeDoCeu>
);
export const CeuLua = () => (
  <IconeDoCeu>
    <LuaPequena x={-2} y={1} />
  </IconeDoCeu>
);
export const CeuSolENuvem = ({ noite = false }: { noite?: boolean }) => (
  <IconeDoCeu>
    {noite ? <LuaPequena x={-4} y={-2} /> : <Sol cx={9} cy={8.5} r={3.4} />}
    <path d={NUVEM} transform="translate(2 1.5) scale(0.9)" fill="#FFFFFF" stroke="#C9C3D6" />
  </IconeDoCeu>
);
export const CeuNuvem = () => (
  <IconeDoCeu>
    <path d={NUVEM} fill="#E7E3EE" stroke="#B4ACC4" />
  </IconeDoCeu>
);
export const CeuChuva = () => (
  <IconeDoCeu>
    <path d={NUVEM} transform="translate(0 -3)" fill="#E9E5F8" stroke="#A99FD6" />
    <path
      d="M8.5 18l-1 3M12.5 18l-1 3M16.5 18l-1 3"
      stroke="#7C6CF0"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </IconeDoCeu>
);
export const CeuTrovoada = () => (
  <IconeDoCeu>
    <path d={NUVEM} transform="translate(0 -3)" fill="#C9C3D6" stroke="#8E87A6" />
    <path d="M12.5 14.5l-2.5 4h2.4l-1.4 4 4-5.2h-2.5l1.4-2.8z" fill="#FFC21A" />
  </IconeDoCeu>
);
export const CeuNeblina = () => (
  <IconeDoCeu>
    <path d={NUVEM} transform="translate(0 -3)" fill="#E7E3EE" stroke="#B4ACC4" />
    <path d="M5 18h14M7 21h10" stroke="#B4ACC4" strokeWidth="1.8" strokeLinecap="round" />
  </IconeDoCeu>
);
/** Pôr do sol: o sol pela metade no horizonte. */
export const CeuPorDoSol = () => (
  <IconeDoCeu>
    <path d="M6.5 16a5.5 5.5 0 0 1 11 0z" fill="url(#r-tigela)" />
    <g stroke="#FF8F63" strokeWidth="1.8" strokeLinecap="round">
      <path d="M12 5.5v2M5.2 8.7l1.4 1.4M18.8 8.7l-1.4 1.4" />
    </g>
    <path d="M3 16h18M7 19.5h10" stroke="#D9401C" strokeWidth="1.8" strokeLinecap="round" />
  </IconeDoCeu>
);
/** Uma moeda: marca o que foi gasto num pedido. */
export const IconeMoeda = ({ tamanho = 18 }: { tamanho?: number }) => (
  <IconeDoCeu tamanho={tamanho}>
    <circle cx="12" cy="13" r="8.5" fill="#D98200" />
    <circle cx="12" cy="11.5" r="8.5" fill="url(#r-bola)" />
    <circle cx="12" cy="11.5" r="5.6" fill="none" stroke="#B26A00" strokeOpacity="0.5" />
    <path
      d="M12 8.3v6.4M13.8 9.6c-.4-.7-1.1-1-1.9-1-1 0-1.8.6-1.8 1.4 0 1.9 3.7 1 3.7 3 0 .8-.8 1.4-1.9 1.4-.8 0-1.6-.4-1.9-1"
      stroke="#8A5200"
      strokeWidth="1.2"
      fill="none"
      strokeLinecap="round"
    />
  </IconeDoCeu>
);
