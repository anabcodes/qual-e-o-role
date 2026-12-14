import { type SubmitEvent, useState } from 'react';
import { IconeEnviar } from './Icones.js';

/** O campo de texto do chat, sempre embaixo. */
export function CampoDeMensagem({
  aoEnviar,
  placeholder,
  rotulo = 'Sua mensagem',
  desativado = false,
}: {
  aoEnviar: (texto: string) => void;
  placeholder: string;
  rotulo?: string;
  desativado?: boolean;
}) {
  const [texto, setTexto] = useState('');
  const enviar = (evento: SubmitEvent) => {
    evento.preventDefault();
    if (desativado || texto.trim() === '') return;
    aoEnviar(texto.trim());
    setTexto('');
  };
  return (
    <form className="campo" onSubmit={enviar}>
      <label htmlFor="mensagem" className="so-leitor">
        {rotulo}
      </label>
      <input
        id="mensagem"
        value={texto}
        maxLength={2000}
        autoComplete="off"
        placeholder={placeholder}
        onChange={(e) => {
          setTexto(e.target.value);
        }}
      />
      <button type="submit" aria-label="Enviar" disabled={desativado || texto.trim() === ''}>
        <IconeEnviar tamanho={18} espessura={2.2} />
      </button>
    </form>
  );
}
