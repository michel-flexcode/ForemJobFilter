/**
 * Forem Job Filter - Background Service Worker
 * =============================================
 * Gère la persistence des données et la communication avec les content scripts.
 * Ce fichier centralise TOUS les accès au storage pour une meilleure maintenabilité.
 * 
 * Responsabilités :
 * - Écouter les messages des content scripts
 * - Lire/écrire dans le storage navigateur
 * - Répondre avec les données demandées
 * 
 * Architecture :
 * - Message passing asynchrone (cross-browser compatible)
 * - Une seule couche d'abstraction pour le storage
 * - Prêt pour futur popup (utilisera aussi ces messages)
 */

// ============================================================================
// CONFIG
// ============================================================================

const api = typeof browser !== "undefined" ? browser : chrome;
const isPromiseApi = typeof browser !== "undefined";

const STORAGE_KEYS = {
  blacklist: "blacklist",
  whitelist: "whitelist",
  options: "filterOptions"
};

// ============================================================================
// STORAGE OPERATIONS (promisified for consistency)
// ============================================================================

/**
 * Lit depuis le storage navigateur.
 * @param {Array} keys - Clés à lire
 * @returns {Promise}
 */
function storageGet(keys) {
  if (isPromiseApi) {
    return api.storage.local.get(keys);
  }

  return new Promise((resolve) => {
    api.storage.local.get(keys, (result) => resolve(result || {}));
  });
}

/**
 * Écrit dans le storage navigateur.
 * @param {Object} data - Données à écrire
 * @returns {Promise}
 */
function storageSet(data) {
  if (isPromiseApi) {
    return api.storage.local.set(data);
  }

  return new Promise((resolve) => {
    api.storage.local.set(data, () => resolve());
  });
}

// ============================================================================
// MESSAGE HANDLERS
// ============================================================================

/**
 * Gère le message "loadState" : récupère all config du storage.
 */
async function handleLoadState(message, sendResponse) {
  try {
    const result = await storageGet([
      STORAGE_KEYS.blacklist,
      STORAGE_KEYS.whitelist,
      STORAGE_KEYS.options
    ]);

    sendResponse({
      success: true,
      data: {
        blacklist: result[STORAGE_KEYS.blacklist] || [],
        whitelist: result[STORAGE_KEYS.whitelist] || [],
        options: result[STORAGE_KEYS.options] || {}
      }
    });
  } catch (error) {
    sendResponse({ success: false, error: error.message });
  }
}

/**
 * Gère le message "saveState" : persiste la config complète.
 */
async function handleSaveState(message, sendResponse) {
  try {
    await storageSet({
      [STORAGE_KEYS.blacklist]: message.blacklist || [],
      [STORAGE_KEYS.whitelist]: message.whitelist || [],
      [STORAGE_KEYS.options]: message.options || {}
    });

    sendResponse({ success: true });
  } catch (error) {
    sendResponse({ success: false, error: error.message });
  }
}

// ============================================================================
// MESSAGE ROUTER
// ============================================================================

/**
 * Dispatcher central pour tous les messages provenant des content scripts.
 * Extensible pour futurs handlers (popup, devtools, etc.).
 */
api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Sans type, ignorer
  if (!message || !message.type) {
    return;
  }

  // Router les messages vers les bons handlers
  switch (message.type) {
    case "loadState":
      handleLoadState(message, sendResponse);
      return true; // indiquer que la response est asynchrone

    case "saveState":
      handleSaveState(message, sendResponse);
      return true;

    default:
      console.warn(`[Background] Unknown message type: ${message.type}`);
      sendResponse({ success: false, error: "Unknown message type" });
      return false;
  }
});

// ============================================================================
// LIFECYCLE
// ============================================================================

// Optionnel : cleanup or init logic au démarrage de l'extension
api.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    console.log("[Background] Extension installée");
    // Futur : naviguer vers page de bienvenue, init config, etc.
  } else if (details.reason === "update") {
    console.log("[Background] Extension mise à jour");
    // Futur : migration de config, cleanup, etc.
  }
});