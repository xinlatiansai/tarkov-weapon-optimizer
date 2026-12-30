import React, { useEffect, useId, useRef, useState } from 'react';
import type { UpdateStatus } from '../types';

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  appVersion: string;
  configuredRepo: string;
  mirrorPrefix: string;
  onSaveMirrorPrefix: (prefix: string) => void;
  updateStatus: UpdateStatus;
  onManualCheckUpdate: () => void;
  onStartUpdate: () => void;
  onRetryInstall: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  appVersion,
  configuredRepo,
  mirrorPrefix,
  onSaveMirrorPrefix,
  updateStatus,
  onManualCheckUpdate,
  onStartUpdate,
  onRetryInstall,
}) => {
  const titleId = useId();
  const mirrorInputId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [mirrorDraft, setMirrorDraft] = useState<string>(mirrorPrefix);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);

  // Open / close native top-layer modal via showModal()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Sync React state when closed via Escape, light-dismiss, or close button
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      setMirrorDraft(mirrorPrefix);
      onClose();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [mirrorPrefix, onClose]);

  // Fallback for browsers without native <dialog closedby="any"> support
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        dialog.close();
      }
    };

    dialog.addEventListener('click', handleBackdropClick);
    return () => dialog.removeEventListener('click', handleBackdropClick);
  }, []);

  const handleSaveMirror = () => {
    onSaveMirrorPrefix(mirrorDraft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleClearMirror = () => {
    setMirrorDraft('');
    onSaveMirrorPrefix('');
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleMirrorKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveMirror();
    }
  };

  const isChecking = updateStatus.kind === 'checking';
  const isDownloading = updateStatus.kind === 'downloading';

  return (
    <dialog
      ref={dialogRef}
      className="m-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="m-dialog-surface">
        <div className="m-dialog-header">
          <h2 id={titleId} className="m-dialog-title">
            应用设置与更新
          </h2>
          <button
            type="button"
            className="m-icon-btn"
            aria-label="关闭设置"
            onClick={() => dialogRef.current?.close()}
          >
            <svg
              className="m-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="m-dialog-body">
          <section className="m-settings-card">
            <div className="m-settings-row">
              <span className="m-settings-label">当前版本</span>
              <span className="m-settings-value m-mono">v{appVersion}</span>
            </div>
            <div className="m-settings-row">
              <span className="m-settings-label">发布仓库</span>
              <span className="m-settings-value m-mono m-ellipsis">
                {configuredRepo || '未配置'}
              </span>
            </div>

            <div className="m-settings-actions">
              <button
                type="button"
                className="m-btn m-btn-primary m-btn-block"
                disabled={isChecking || isDownloading}
                onClick={onManualCheckUpdate}
              >
                {isChecking ? '正在检查更新...' : '手动检查更新'}
              </button>
            </div>

            {updateStatus.kind === 'up-to-date' && (
              <p className="m-status-note is-success">
                {configuredRepo
                  ? '当前已是最新版本。'
                  : '当前构建未绑定 GitHub 仓库，跳过在线检查。'}
              </p>
            )}

            {updateStatus.kind === 'available' && (
              <div className="m-status-box is-gold">
                <div className="m-status-box-text">
                  发现新版本 <strong>{updateStatus.release.tagName}</strong>
                </div>
                <button
                  type="button"
                  className="m-btn m-btn-gold"
                  onClick={() => {
                    dialogRef.current?.close();
                    onStartUpdate();
                  }}
                >
                  立即更新
                </button>
              </div>
            )}

            {updateStatus.kind === 'downloading' && (
              <div className="m-status-box">
                <div className="m-status-box-text">
                  正在下载 {updateStatus.release.tagName} ({updateStatus.progress}%)
                </div>
                <div className="m-progress-track">
                  <div
                    className="m-progress-fill"
                    style={{ width: `${updateStatus.progress}%` }}
                  />
                </div>
              </div>
            )}

            {updateStatus.kind === 'installing' && (
              <p className="m-status-note is-success">
                已调起 Android 系统安装器，请按系统提示完成更新。
              </p>
            )}

            {updateStatus.kind === 'permission-needed' && (
              <div className="m-status-box is-gold">
                <div className="m-status-box-text">
                  请在系统设置中允许“安装未知应用”，返回后点击继续安装。
                </div>
                <button
                  type="button"
                  className="m-btn m-btn-gold"
                  onClick={onRetryInstall}
                >
                  继续安装
                </button>
              </div>
            )}

            {updateStatus.kind === 'error' && (
              <p className="m-status-note is-error">
                检查/更新失败：{updateStatus.message}
              </p>
            )}
          </section>

          <section className="m-settings-card">
            <label htmlFor={mirrorInputId} className="m-field-label">
              GitHub 镜像加速前缀（可选）
            </label>
            <p className="m-field-hint">
              国内网络下载 APK 缓慢时，可填写如 <code className="m-code">https://gh-proxy.com/</code>，留空则直连 GitHub。
            </p>
            <input
              id={mirrorInputId}
              type="url"
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="m-input"
              placeholder="例如 https://gh-proxy.com/"
              value={mirrorDraft}
              onChange={(e) => setMirrorDraft(e.target.value)}
              onKeyDown={handleMirrorKeyDown}
            />
            <div className="m-btn-row">
              <button
                type="button"
                className="m-btn m-btn-primary"
                onClick={handleSaveMirror}
              >
                保存镜像
              </button>
              <button
                type="button"
                className="m-btn m-btn-ghost"
                disabled={!mirrorDraft && !mirrorPrefix}
                onClick={handleClearMirror}
              >
                清除
              </button>
            </div>
            {savedNotice && (
              <p className="m-status-note is-success">镜像设置已保存。</p>
            )}
          </section>
        </div>
      </div>
    </dialog>
  );
};
