// Cloud Functions for Smart College Bus Tracking (Team Winter Warriors)

export {
  onLocationCreated,
  processLocationUpdate,
  createFirestoreEtaStore,
  type EtaStore,
  type EtaHandlerDeps,
  type TripEtaPatch,
  type ProcessLocationResult,
} from './eta.js';

export {
  onTripUpdated,
  onNoticeCreated,
  dispatchAlertIfNew,
  handleTripUpdateForAlerts,
  handleNoticeCreatedForAlerts,
  buildAlertIdempotencyKey,
  shouldNotifyRecipient,
  createFirestoreAlertStore,
  createFcmPushSender,
  createDefaultAlertDeps,
  DELAY_ALERT_THRESHOLD_MINUTES,
  FCM_MULTICAST_LIMIT,
  type AlertRecipient,
  type AlertDispatchPayload,
  type AlertDispatchDeps,
  type AlertStore,
  type PushMessage,
  type PushSendResult,
  type PushSender,
  type DispatchAlertResult,
} from './alerts.js';

export {
  generateParentInviteCode,
  redeemParentInviteCode,
  generateParentInviteCodeHandler,
  redeemParentInviteCodeHandler,
  generateRandomInviteCode,
  createFirestoreParentLinkStore,
  createFirebaseParentAuthAdapter,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  DEFAULT_INVITE_TTL_MS,
  type CallableAuthContext,
  type ParentCustomClaims,
  type ParentLinkStore,
  type ParentAuthAdapter,
  type ParentLinkDeps,
  type GenerateParentInviteCodeResult,
  type RedeemParentInviteCodeResult,
} from './parentLinks.js';

export {
  cleanupExpiredLocations,
  cleanupExpiredLocationsHandler,
  createFirestoreCleanupStore,
  CLEANUP_BATCH_SIZE,
  MAX_CLEANUP_BATCHES_PER_RUN,
  type CleanupStore,
  type CleanupResult,
} from './cleanup.js';

export {
  getAdminApp,
  getDb,
  getAdminAuth,
  getAdminMessaging,
  timestampToMillis,
  isAlreadyExistsError,
} from './firebase.js';
