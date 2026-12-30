import React from 'react';
import type { UpdateStatus } from '../types';

export interface UpdateBannerProps {
  status: UpdateStatus;
  dismissed: boolean;
  onDismiss: () => void;
  onStartUpdate: () => void;
  onRetryInstall: () => void;
}

export const UpdateBanner: React.FC<UpdateBannerProps> = ({
  status,
  dismissed,
  onDismiss,
  onStartUpdate,
  onRetryInstall,
}) => {
  if (dismissed) return null;

  if (
    status.kind !== 'available' &&
    status.kind !== 'downloading' &&
    status.kind !== 'installing' &&
    status.kind !== 'permission-needed'
  ) {
    return null;
  }

  return (
    <aside className="m-update-banner" role="status" aria-live="polite">
      {status.kind === 'available' && (
        <div className="m-update-row">
          <div className="m-update-info">
            <span className="m-update-tag">新版本 {status.release.tagName}</span>
            <span className="m-update-sub">点击下载最新优化器 APK</span>
          </div>
          <div className="m-update-controls">
            <button
              type="button"
              className="m-btn m-btn-gold m-btn-compact"
              onClick={onStartUpdate}
            >
              立即更新
            </button>
            <button
              type="button"
              className="m-icon-btn m-update-close"
              aria-label="忽略此次更新提示"
              onClick={onDismiss}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {status.kind === 'downloading' && (
        <div className="m-update-progress-wrap">
          <div className="m-update-progress-head">
            <span className="m-update-tag">正在下载 {status.release.tagName}</span>
            <span className="m-mono">{status.progress}%</span>
          </div>
          <div className="m-progress-track">
            <div
              className="m-progress-fill"
              style={{ width: `${status.progress}%` }}
            />
          </div>
        </div>
      )}

      {status.kind === 'installing' && (
        <div className="m-update-row">
          <div className="m-update-info">
            <span className="m-update-tag">正在调起安装器...</span>
            <span className="m-update-sub">{status.release.tagName}</span>
          </div>
          <button
            type="button"
            className="m-icon-btn m-update-close"
            aria-label="关闭提示"
            onClick={onDismiss}
          >
            ×
          </button>
        </div>
      )}

      {status.kind === 'permission-needed' && (
        <div className="m-update-row">
          <div className="m-update-info">
            <span className="m-update-tag">需要安装权限</span>
            <span className="m-update-sub">请先允许“安装未知应用”，然后继续</span>
          </div>
          <div className="m-update-controls">
            <button
              type="button"
              className="m-btn m-btn-gold m-btn-compact"
              onClick={onRetryInstall}
            >
              继续安装
            </button>
            <button
              type="button"
              className="m-icon-btn m-update-close"
              aria-label="关闭提示"
              onClick={onDismiss}
            >
              ×
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};
