const DoramaLandProvider = require('./doramaland');
const SeasonvarProvider = require('./seasonvar');
const DoramyClubProvider = require('./doramyclub');
const KinogoProvider = require('./kinogo');
const AmdProvider = require('./amd');
const DoramaliveProvider = require('./doramalive');

class ProviderManager {
  constructor() {
    this.providers = new Map();

    // Регистрируем провайдеры
    this.register(new DoramaLandProvider());
    this.register(new SeasonvarProvider());
    this.register(new DoramyClubProvider());
    this.register(new KinogoProvider());
    this.register(new AmdProvider());
    this.register(new DoramaliveProvider());

    // Провайдер по умолчанию
    this.currentProviderId = 'seasonvar';
  }

  register(provider) {
    this.providers.set(provider.id, provider);
  }

  getProvider(id) {
    const providerId = id || this.currentProviderId;
    const provider = this.providers.get(providerId);
    if (!provider) {
      throw new Error(`Провайдер "${providerId}" не найден`);
    }
    return provider;
  }

  setProvider(id) {
    if (!this.providers.has(id)) {
      throw new Error(`Неизвестный провайдер: ${id}`);
    }
    this.currentProviderId = id;
    return this.providers.get(id);
  }

  getCurrentProvider() {
    return this.getProvider(this.currentProviderId);
  }

  /**
   * Маршрутизация по URL без url.includes(): сначала явный providerId-подсказка
   * (он хранится в самом элементе/деталях), затем hostname провайдера, затем текущий.
   */
  resolveProviderForUrl(url, providerIdHint = null) {
    if (providerIdHint && this.providers.has(providerIdHint)) {
      return this.providers.get(providerIdHint);
    }
    if (url) {
      for (const provider of this.providers.values()) {
        if (typeof provider.matchesUrl === 'function' && provider.matchesUrl(url)) {
          return provider;
        }
      }
    }
    return this.getCurrentProvider();
  }

  getAvailableProviders() {
    const list = [];
    for (const [id, prov] of this.providers.entries()) {
      list.push({
        id: prov.id,
        name: prov.name,
        baseUrl: prov.baseUrl,
        active: id === this.currentProviderId,
      });
    }
    return list;
  }
}

module.exports = new ProviderManager();
