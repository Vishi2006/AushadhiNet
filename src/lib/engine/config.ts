/**
 * Centralized, typed configuration constants for AushadhiNet's deterministic
 * forecasting, expiry, redistribution, and procurement engines.
 */
export const ENGINE_CONFIG = {
  /** Milliseconds in one UTC calendar day. */
  MS_PER_DAY: 1000 * 60 * 60 * 24,
  /** Earth mean radius in kilometers for Haversine distance estimation. */
  EARTH_RADIUS_KM: 6371,

  /** Weight applied to the most recent 7-day consumption window in WMA. */
  WMA_RECENT_WEIGHT: 0.6,
  /** Weight applied to the prior 23-day consumption window in WMA. */
  WMA_PRIOR_WEIGHT: 0.4,
  /** Number of recent days in the primary WMA window. */
  WMA_RECENT_WINDOW_DAYS: 7,
  /** Number of prior days in the secondary WMA window. */
  WMA_PRIOR_WINDOW_DAYS: 23,

  /** Minimum days of safety stock a donor facility must retain after transfer. */
  DONOR_SAFETY_FLOOR_DAYS: 14,
  /** Days-of-stock buffer above supplier lead time for CRITICAL classification. */
  CRITICAL_LEAD_TIME_BUFFER_DAYS: 4,
  /** Days-of-stock buffer above supplier lead time for WARNING classification. */
  WARNING_LEAD_TIME_BUFFER_DAYS: 10,
  /** Sentinel days-of-stock value when daily burn rate is zero. */
  ZERO_BURN_DAYS_SENTINEL: 999,

  /** Expiry horizon (days) flagged as wastage risk when burn rate is zero. */
  EXPIRY_ZERO_BURN_WINDOW_DAYS: 90,
  /** Expiry horizon (days) treated as priority FEFO expiring batch in redistribution. */
  EXPIRY_PRIORITY_WINDOW_DAYS: 60,

  /** Minimum distinct observation days required for ML rolling-origin backtesting. */
  ML_MIN_OBSERVATIONS: 7,
  /** Fraction of observations used for training in rolling-origin backtesting. */
  ML_TRAIN_RATIO: 0.7,
  /** Minimum training observations in rolling-origin split. */
  ML_MIN_TRAIN_OBSERVATIONS: 5,
  /** Holt exponential smoothing level coefficient. */
  HOLT_ALPHA: 0.35,
  /** Holt exponential smoothing trend coefficient. */
  HOLT_BETA: 0.15,
} as const;
