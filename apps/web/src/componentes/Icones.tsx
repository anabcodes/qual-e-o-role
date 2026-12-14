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

export const IconeComer = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 21V3c-2 1-3 4-3 8h3" />
  </Icone>
);
export const IconeEsporte = (p: PropsDoIcone) => (
  <Icone {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </Icone>
);
export const IconeCultura = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M3 21h18M5 21V10M19 21V10M9 21v-7h6v7M2 10l10-6 10 6" />
  </Icone>
);
export const IconeArLivre = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M12 22v-6M7 16h10l-5-8-5 8zM9 11h6l-3-6-3 6z" />
  </Icone>
);
export const IconeNoite = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
  </Icone>
);
export const IconeCriancas = (p: PropsDoIcone) => (
  <Icone {...p}>
    <circle cx="8" cy="6" r="2.5" />
    <circle cx="16.5" cy="9" r="2" />
    <path d="M4 21v-6a4 4 0 0 1 8 0v6M13.5 21v-4a3 3 0 0 1 6 0v4" />
  </Icone>
);
export const IconeEstrela = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M12 3l2.2 5.6L20 9.3l-4.4 3.9 1.3 5.8L12 16l-4.9 3 1.3-5.8L4 9.3l5.8-.7z" />
  </Icone>
);
/** Votação do rolê (M9): uma urna com o voto entrando. */
export const IconeVotacao = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M4 13h16v7H4zM8 13V5h8v8M10.5 9l1.5 1.5L14.5 8" />
  </Icone>
);
/** Minhas conversas (M8): o botão que abre a lista no celular. */
export const IconeConversas = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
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
export const IconeLocal = (p: PropsDoIcone) => (
  <Icone {...p}>
    <path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" />
    <circle cx="12" cy="10" r="2.5" />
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
