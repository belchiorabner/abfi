// Acesso à Pluggy no servidor, pelo SDK oficial.
import { PluggyClient } from 'pluggy-sdk';

export const criarCliente = ({ clientId, clientSecret }) => new PluggyClient({ clientId, clientSecret });
