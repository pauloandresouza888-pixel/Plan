import { defineConfig } from 'vite';

// host: true faz o servidor escutar em 0.0.0.0 (necessário para abrir no celular
// na mesma rede Wi-Fi usando o endereço "Network" exibido pelo Vite).
// allowedHosts libera os domínios de preview hospedados (*.e2b.app). Sem isso o
// Vite 8 responde 403 ao abrir o jogo por um link público de preview. Localhost,
// 127.0.0.1 e endereços de rede (192.168.x.x) continuam liberados por padrão.
export default defineConfig({
  server: { host: true, port: 5173, allowedHosts: ['.e2b.app'] },
  preview: { host: true, port: 4173, allowedHosts: ['.e2b.app'] },
  build: { target: 'es2020' }
});
