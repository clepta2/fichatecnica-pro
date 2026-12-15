/**
 * FichaTecnica Pro SDK v1.0.0
 * Biblioteca cliente oficial para integração com a API FichaTecnica Pro (OZPro Cloud).
 * Compatível com Node.js (18+), navegadores modernos, Bun e Cloudflare Workers.
 *
 * @license MIT
 * @see https://github.com/clepta2/fichatecnica-pro
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FichaTecnicaPro = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Sem host padrão embutido: configure config.baseUrl com o host do
  // Worker Cloudflare publicado (ex.: 'https://<endpoint-cloudflare>').
  const DEFAULT_BASE_URL = '';
  const DEFAULT_TIMEOUT = 10000;

  // Modelos de amostra para testes em modo Sandbox (sem chave paga)
  const SANDBOX_MOCKS = {
    '10320': {
      id: 'samsung-galaxy-s26-ultra',
      brand: 'Samsung',
      name: 'Galaxy S26 Ultra',
      line: 'Galaxy S',
      nid: '10320',
      price: 6749,
      release: '2026/1',
      scores: { hardware: 9.2, tela: 9.1, camera: 8.7, desempenho: 9.3 },
      specs: {
        so: 'Android 16 · One UI 8.5',
        sim: 'Dual SIM', g5: true, nfc: true,
        dimensoes: '163.6 x 78.1 x 7.9 mm', peso: '214 g', resistencia: 'IP68',
        processador: 'Snapdragon 8 Elite Gen 5', cpu: '2x 4.74 GHz + 6x 3.62 GHz', gpu: 'Adreno 840',
        ram: 16, memoria: 256, expansivel: false,
        tela: { polegadas: 6.9, resolucao: '3120 x 1440', densidade: 500, tipo: 'Dynamic AMOLED 2X', fps: '120 Hz' },
        camera: { mp: 200, resolucao: '16330 x 12247', sensor: '1/1.3"', abertura: 'F 1.4', estabilizacao: 'Óptica OIS', flash: true, frontal: '12 MP F 2.2' },
        video: '8K UHD', fpsVideo: 30, videoFrontal: '4K (2160p), 60fps',
        wifi: 'Wi-Fi 7', bluetooth: '6.0 com A2DP/LE', usb: 'Type-C 3.2',
        gps: 'A-GPS/GLONASS/BeiDou/Galileo/QZSS',
        sensores: ['Acelerômetro', 'Giroscópio', 'Bússola', 'Impressão digital', 'Sensor de proximidade', 'Barômetro'],
        bateria: { tipo: 'Li-Po', mah: 5000 }
      },
      desc: 'Super flagship Samsung com Snapdragon 8 Elite Gen 5, 16 GB de RAM e câmera de 200 MP.'
    },
    '9712': {
      id: 'apple-iphone-18-pro-max',
      brand: 'Apple',
      name: 'iPhone 18 Pro Max',
      line: 'iPhone',
      nid: '9712',
      price: 10291,
      release: '2026/3',
      scores: { hardware: 8.5, tela: 9.2, camera: 9.4, desempenho: 9.6 },
      specs: {
        so: 'iOS 27',
        sim: 'Nano + eSIM', g5: true, nfc: true,
        dimensoes: '163.4 x 78 x 8.75 mm', peso: '249 g', resistencia: 'IP68',
        processador: 'Apple A20 Pro', cpu: '2x Desempenho + 4x Eficiência', gpu: 'Apple GPU (7-core)',
        ram: 12, memoria: 256, expansivel: false,
        tela: { polegadas: 6.9, resolucao: '2868 x 1320', densidade: 460, tipo: 'Super Retina XDR OLED', fps: '120 Hz' },
        camera: { mp: 48, resolucao: '8000 x 6000', sensor: '1/1.28"', abertura: 'F 1.48-4.0', estabilizacao: 'Óptica Sensor-shift', flash: true, frontal: '18 MP F 1.9' },
        video: '4K (2160p)', fpsVideo: 120, videoFrontal: '4K (2160p), 60fps',
        wifi: 'Wi-Fi 7', bluetooth: '6.0 com A2DP/LE', usb: 'Type-C 3.2 Gen2',
        gps: 'A-GPS/GLONASS/BeiDou/Galileo/QZSS/NavIC',
        sensores: ['Face ID', 'Acelerômetro', 'Giroscópio', 'Bússola', 'Barômetro', 'Sensor de proximidade'],
        bateria: { tipo: 'Li-Ion', mah: 5391 }
      },
      desc: 'Topo de linha da Apple com chip A20 Pro de 2nm, 12 GB RAM e câmera teleobjetiva avançada.'
    }
  };

  class FichaTecnicaPro {
    /**
     * @param {Object} [config]
     * @param {string} [config.apiKey] - Chave da API ('SUA_CHAVE_AQUI')
     * @param {string} [config.baseUrl] - URL base do Worker Cloudflare publicado
     *   (ex.: 'https://<endpoint-cloudflare>'); obrigatória para chamadas remotas
     * @param {number} [config.timeoutMs] - Timeout da requisição em milissegundos
     */
    constructor(config = {}) {
      this.apiKey = config.apiKey || (typeof process !== 'undefined' && process.env && process.env.FICHATECNICA_API_KEY) || '';
      this.baseUrl = String(config.baseUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
      this.timeoutMs = config.timeoutMs || DEFAULT_TIMEOUT;
      this.cache = new Map();
    }

    /**
     * Monta os headers de autenticação oficial RFC 6750
     * @private
     */
    _getHeaders() {
      const headers = {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'FichaTecnicaPro-SDK/1.0.0'
      };
      if (this.apiKey) {
        headers['Authorization'] = `****** ${this.apiKey}`;
        headers['x-api-key'] = this.apiKey;
      }
      return headers;
    }

    /**
     * Executa chamada HTTP com timeout e tratamento de erros
     * @private
     */
    async _request(path, params = {}) {
      if (!this.baseUrl) {
        if (!this.apiKey && (path.includes('/fichas/') || path.includes('/busca'))) {
          return this._sandboxFallback(path, params);
        }
        throw new Error('baseUrl não configurada: passe config.baseUrl com o host do Worker Cloudflare publicado (ex.: https://<endpoint-cloudflare>). Nenhum host padrão é embutido no SDK.');
      }
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && v !== '') {
          qs.set(k, String(v));
        }
      }
      const url = `${this.baseUrl}${path}${qs.toString() ? '?' + qs.toString() : ''}`;

      // Verifica cache em memória
      const cacheKey = url;
      if (this.cache.has(cacheKey)) {
        return this.cache.get(cacheKey);
      }

      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), this.timeoutMs) : null;

      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: this._getHeaders(),
          signal: controller ? controller.signal : undefined
        });

        if (timeoutId) clearTimeout(timeoutId);

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const err = new Error(errData.message || `Erro na API FichaTecnica Pro (HTTP ${res.status})`);
          err.status = res.status;
          err.code = errData.code || 'API_ERROR';
          err.details = errData;
          throw err;
        }

        const data = await res.json();
        this.cache.set(cacheKey, data);
        return data;
      } catch (err) {
        if (timeoutId) clearTimeout(timeoutId);

        // Fallback gracioso para modo Sandbox se estiver sem chave ou offline
        if (!this.apiKey && (path.includes('/fichas/') || path.includes('/busca'))) {
          return this._sandboxFallback(path, params);
        }
        throw err;
      }
    }

    /**
     * Fallback para testes sem chave (retorna modelos de demonstração)
     * @private
     */
    _sandboxFallback(path, params) {
      if (path.startsWith('/api/fichas/')) {
        const id = path.replace('/api/fichas/', '').trim();
        const found = Object.values(SANDBOX_MOCKS).find(m => m.id === id || m.nid === id);
        if (found) return { ok: true, data: found, sandbox: true };
      }
      return {
        ok: true,
        sandbox: true,
        total: 2,
        data: [
          { nid: '10320', brand: 'Samsung', name: 'Galaxy S26 Ultra', so: 'Android 16', cameraMp: 200, ramGb: 16, cpuGhz: 4.74, telaPolegadas: 6.9, resolucao: '1440x3120', notaGeral: 9.2 },
          { nid: '9712', brand: 'Apple', name: 'iPhone 18 Pro Max', so: 'iOS 27', cameraMp: 48, ramGb: 12, cpuGhz: 4.3, telaPolegadas: 6.9, resolucao: '1320x2868', notaGeral: 9.6 }
        ]
      };
    }

    /**
     * Busca aparelhos no catálogo por nome, marca ou especificações
     * @param {string} termo - Nome ou parte do modelo (ex: "Galaxy S26", "iPhone 18")
     * @param {Object} [options] - Filtros adicionais (marca, ano, ramMin, limite, pagina)
     * @returns {Promise<Array>}
     */
    async buscar(termo, options = {}) {
      return this._request('/api/fichas/busca', { q: termo, ...options });
    }

    /**
     * Obtém a ficha técnica completa e detalhada de um aparelho
     * @param {string} idOuNid - Slug do aparelho (ex: "samsung-galaxy-s26-ultra") ou NID numérico ("10320")
     * @returns {Promise<Object>}
     */
    async obter(idOuNid) {
      if (!idOuNid) throw new Error('Parâmetro idOuNid é obrigatório.');
      return this._request(`/api/fichas/${encodeURIComponent(idOuNid)}`);
    }

    /**
     * Retorna a lista de todas as 119 marcas cadastradas
     * @returns {Promise<string[]>}
     */
    async listarMarcas() {
      return this._request('/api/fichas/marcas');
    }

    /**
     * Compara dois aparelhos lado a lado e calcula as vantagens técnicas
     * @param {string} idA - Slug ou NID do primeiro aparelho
     * @param {string} idB - Slug ou NID do segundo aparelho
     * @returns {Promise<Object>}
     */
    async comparar(idA, idB) {
      if (!idA || !idB) throw new Error('É necessário informar os dois aparelhos para comparação.');
      return this._request('/api/fichas/comparar', { a: idA, b: idB });
    }

    /**
     * Constrói a URL otimizada da foto do aparelho servida via Cloudflare R2 / Edge Cache
     * @param {string|number} nid - NID oficial do aparelho
     * @param {Object} [options]
     * @param {boolean} [options.raw] - Se true, serve o arquivo binário direto (jpeg/webp)
     * @returns {string}
     */
    obterFotoUrl(nid, options = {}) {
      if (!this.baseUrl) {
        throw new Error('baseUrl não configurada: passe config.baseUrl com o host do Worker Cloudflare publicado (ex.: https://<endpoint-cloudflare>).');
      }
      const cleanNid = String(nid || '').replace(/\D/g, '');
      const rawParam = options.raw ? '&raw=1' : '';
      return `${this.baseUrl}/api/ficha-foto?nid=${cleanNid}${rawParam}`;
    }
  }

  return FichaTecnicaPro;
});
