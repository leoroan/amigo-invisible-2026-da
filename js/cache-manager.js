/**
 * CacheManager - Caché por sesión y usuario.
 *
 * get(): lectura síncrona.
 * set(): almacenamiento.
 * invalidate(): invalidación selectiva.
 * getOrFetch(): obtiene de caché o ejecuta una consulta, evitando duplicados.
 */
export class CacheManager {
  static pendingRequests = new Map();

  static generateKey(tableName, userId = null) {
    return userId ? `cache_${tableName}_${userId}` : `cache_${tableName}`;
  }

  /**
   * Devuelve los datos almacenados o null si no existen/expiraron.
   */
  static get(tableName, userId = null, ttl = 5 * 60 * 1000) {
    const key = this.generateKey(tableName, userId);

    try {
      const cached = sessionStorage.getItem(key);
      if (!cached) return null;

      const { data, timestamp } = JSON.parse(cached);
      const age = Date.now() - timestamp;

      if (!Number.isFinite(age) || age < 0 || age > ttl) {
        this.invalidate(tableName, userId);
        return null;
      }

      return data;
    } catch (error) {
      console.warn("[CacheManager] Error reading cache:", error);
      this.invalidate(tableName, userId);
      return null;
    }
  }

  /**
   * Almacena datos en sessionStorage.
   */
  static set(tableName, data, userId = null) {
    const key = this.generateKey(tableName, userId);

    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          data,
          timestamp: Date.now(),
        }),
      );
    } catch (error) {
      console.warn("[CacheManager] Error writing cache:", error);
    }
  }

  /**
   * Obtiene datos de caché o ejecuta fetcher si no existen.
   * Evita ejecutar varias consultas concurrentes para la misma clave.
   */
  static async getOrFetch(tableName, userId, fetcher, ttl = 5 * 60 * 1000) {
    const cached = this.get(tableName, userId, ttl);

    if (cached !== null) return cached;

    const key = this.generateKey(tableName, userId);

    if (this.pendingRequests.has(key)) {
      return this.pendingRequests.get(key);
    }

    const request = (async () => {
      try {
        const data = await fetcher();

        if (data !== null && data !== undefined) {
          this.set(tableName, data, userId);
        }

        return data;
      } finally {
        this.pendingRequests.delete(key);
      }
    })();

    this.pendingRequests.set(key, request);

    return request;
  }

  static invalidate(tableName, userId = null) {
    const key = this.generateKey(tableName, userId);

    try {
      sessionStorage.removeItem(key);
    } catch (error) {
      console.warn("[CacheManager] Error invalidating cache:", error);
    }
  }

  static invalidateAll() {
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i);

        if (key?.startsWith("cache_")) {
          sessionStorage.removeItem(key);
        }
      }
    } catch (error) {
      console.warn("[CacheManager] Error invalidating all cache:", error);
    }
  }

  static has(tableName, userId = null, ttl = 5 * 60 * 1000) {
    return this.get(tableName, userId, ttl) !== null;
  }
}

/**
 * Helper para invalidar caché después de una escritura.
 */
export function invalidateCacheAfterWrite(tableName, userId = null) {
  CacheManager.invalidate(tableName, userId);
}
