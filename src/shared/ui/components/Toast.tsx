import React from 'react';
import styles from '../styles/Toast.module.css';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

/**
 * Toast banner for lightweight, non-blocking feedback.
 */
interface ToastProps {
  message?: string;
  toastType?: ToastType; 
  placement?: 'global' | 'inline' | 'bottom';
  onClose?: () => void;
  action?: { label: string; onClick: () => void; disabled?: boolean };
}

function Toast({ message = '', toastType = 'info', placement = 'global', onClose, action }: ToastProps) {
  if (!message || !String(message).length) return null;

  const containerClass = {
    global: styles.toastContainer,
    inline: styles.toastInlineContainer,
    bottom: `${styles.toastContainer} ${styles.toastBottomContainer}`,
  }[placement];

  const typeClass =
    toastType === 'success'
      ? styles.success
      : toastType === 'warning'
      ? styles.warning
      : toastType === 'error'
      ? styles.error
      : styles.info;

  return (
    <div className={containerClass} role="status" aria-live="polite">
      <div className={`${styles.toast} ${typeClass}`}>
        <span className={styles.icon} aria-hidden="true">
          {toastType === 'success' && '✓'}
          {toastType === 'error' && '⚠'}
          {toastType === 'warning' && '⚠'}
          {toastType === 'info' && 'ℹ'}
        </span>
        <p className={styles.msg}>{message}</p>
        {action && (
          <button type="button" className={styles.actionBtn} onClick={action.onClick} disabled={action.disabled}>
            {action.label}
          </button>
        )}
        {typeof onClose === 'function' && (
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="Dismiss notification"
            onClick={onClose}
          >
            ×
          </button>
        )}
      </div>
    </div>
  );
}

export default Toast;
