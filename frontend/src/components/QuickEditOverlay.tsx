import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Copy, ExternalLink, FolderPlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { BootstrapResponse } from '../types';

export type ContextTarget =
  | {
      kind: 'service';
      groupIndex: number;
      itemIndex: number;
      name: string;
      urlLan: string;
      urlRemote: string;
      description: string;
      icon: string;
      activeUrl: string;
    }
  | {
      kind: 'service-group';
      groupIndex: number;
      name: string;
      itemCount: number;
    }
  | {
      kind: 'bookmark';
      groupIndex: number;
      itemIndex: number;
      name: string;
      url: string;
      icon: string;
    }
  | {
      kind: 'bookmark-group';
      groupIndex: number;
      name: string;
      itemCount: number;
    }
  | {
      kind: 'bookmarks-root';
    };

export type ModalAction =
  | {
      kind: 'edit-service';
      groupIndex: number;
      itemIndex: number;
      name: string;
      urlLan: string;
      urlRemote: string;
      description: string;
      icon: string;
    }
  | {
      kind: 'add-service';
      groupIndex: number;
      groupName: string;
    }
  | {
      kind: 'edit-service-group';
      groupIndex: number;
      name: string;
    }
  | {
      kind: 'add-service-group';
    }
  | {
      kind: 'delete-service';
      groupIndex: number;
      itemIndex: number;
      name: string;
    }
  | {
      kind: 'delete-service-group';
      groupIndex: number;
      name: string;
      itemCount: number;
    }
  | {
      kind: 'edit-bookmark';
      groupIndex: number;
      itemIndex: number;
      name: string;
      url: string;
      icon: string;
    }
  | {
      kind: 'add-bookmark';
      groupIndex: number;
      groupName: string;
    }
  | {
      kind: 'edit-bookmark-group';
      groupIndex: number;
      name: string;
    }
  | {
      kind: 'add-bookmark-group';
    }
  | {
      kind: 'delete-bookmark';
      groupIndex: number;
      itemIndex: number;
      name: string;
    }
  | {
      kind: 'delete-bookmark-group';
      groupIndex: number;
      name: string;
      itemCount: number;
    };

export interface ContextMenuState {
  x: number;
  y: number;
  target: ContextTarget;
}

export interface CollapsedChange {
  type: 'rename' | 'delete';
  oldName: string;
  newName?: string;
}

interface QuickEditOverlayProps {
  menu: ContextMenuState | null;
  modal: ModalAction | null;
  onCloseMenu: () => void;
  onStartModal: (action: ModalAction) => void;
  onCloseModal: () => void;
  onSaved: (nextBootstrap: BootstrapResponse, collapsedChange?: CollapsedChange) => void;
  onNotify?: (message: string) => void;
}

function stripIconVersion(raw: string): string {
  if (!raw.startsWith('/icons/')) return raw;
  const qIdx = raw.indexOf('?');
  return qIdx >= 0 ? raw.slice(0, qIdx) : raw;
}

function getLinkUrl(target: ContextTarget): string {
  if (target.kind === 'service') {
    return target.activeUrl && target.activeUrl !== '#' ? target.activeUrl : '';
  }
  if (target.kind === 'bookmark') {
    return target.url && target.url !== '#' ? target.url : '';
  }
  return '';
}

function getModalTitle(action: ModalAction): string {
  switch (action.kind) {
    case 'edit-service':
      return '编辑服务';
    case 'add-service':
      return `添加服务 · ${action.groupName}`;
    case 'edit-service-group':
      return '编辑分类名称';
    case 'add-service-group':
      return '新增分类';
    case 'delete-service':
      return '删除服务';
    case 'delete-service-group':
      return '删除分类';
    case 'edit-bookmark':
      return '编辑书签';
    case 'add-bookmark':
      return `添加书签 · ${action.groupName}`;
    case 'edit-bookmark-group':
      return '编辑分类名称';
    case 'add-bookmark-group':
      return '新增书签分类';
    case 'delete-bookmark':
      return '删除书签';
    case 'delete-bookmark-group':
      return '删除书签分类';
  }
}

type DeleteAction = Extract<
  ModalAction,
  { kind: 'delete-service' | 'delete-service-group' | 'delete-bookmark' | 'delete-bookmark-group' }
>;

function isDeleteAction(action: ModalAction): action is DeleteAction {
  return (
    action.kind === 'delete-service' ||
    action.kind === 'delete-service-group' ||
    action.kind === 'delete-bookmark' ||
    action.kind === 'delete-bookmark-group'
  );
}

function ContextMenuPopup({
  menu,
  onClose,
  onStartModal,
  onNotify,
}: {
  menu: ContextMenuState;
  onClose: () => void;
  onStartModal: (action: ModalAction) => void;
  onNotify?: (message: string) => void;
}) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const skipRestoreRef = useRef(false);
  const [layout, setLayout] = useState({
    left: menu.x,
    top: menu.y,
    origin: 'top left',
  });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const flipX = menu.x + rect.width + pad > window.innerWidth;
    const flipY = menu.y + rect.height + pad > window.innerHeight;
    const rawLeft = flipX ? menu.x - rect.width : menu.x;
    const rawTop = flipY ? menu.y - rect.height : menu.y;
    const left = Math.max(pad, Math.min(rawLeft, window.innerWidth - rect.width - pad));
    const top = Math.max(pad, Math.min(rawTop, window.innerHeight - rect.height - pad));
    const origin = `${flipY ? 'bottom' : 'top'} ${flipX ? 'right' : 'left'}`;
    setLayout({ left, top, origin });
  }, [menu.x, menu.y, menu.target]);

  useEffect(() => {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    skipRestoreRef.current = false;

    const getItems = () =>
      Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

    const rafId = window.requestAnimationFrame(() => {
      getItems()[0]?.focus();
    });

    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        onClose();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
        const items = getItems();
        if (!items.length) return;
        e.preventDefault();
        const curIdx = items.indexOf(document.activeElement as HTMLElement);
        let nextIdx = 0;
        if (e.key === 'Home') {
          nextIdx = 0;
        } else if (e.key === 'End') {
          nextIdx = items.length - 1;
        } else if (e.key === 'ArrowDown') {
          nextIdx = curIdx < 0 ? 0 : (curIdx + 1) % items.length;
        } else {
          nextIdx = curIdx < 0 ? items.length - 1 : (curIdx - 1 + items.length) % items.length;
        }
        items[nextIdx]?.focus();
      }
    };
    const onDismiss = () => onClose();

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onDismiss, true);
    window.addEventListener('resize', onDismiss);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onDismiss, true);
      window.removeEventListener('resize', onDismiss);
      if (!skipRestoreRef.current) {
        const prev = restoreFocusRef.current;
        if (prev && prev.isConnected && typeof prev.focus === 'function') {
          prev.focus({ preventScroll: true });
        }
      }
    };
  }, [onClose]);

  const openModal = (action: ModalAction) => {
    skipRestoreRef.current = true;
    onClose();
    onStartModal(action);
  };

  const linkUrl = getLinkUrl(menu.target);

  const handleCopy = async () => {
    onClose();
    if (!linkUrl) return;
    try {
      await navigator.clipboard.writeText(linkUrl);
      onNotify?.('已复制链接');
    } catch {
      onNotify?.('复制失败，请手动复制');
    }
  };

  const t = menu.target;

  return (
    <div
      ref={menuRef}
      role="menu"
      className="context-menu"
      style={{
        left: `${layout.left}px`,
        top: `${layout.top}px`,
        transformOrigin: layout.origin,
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {t.kind === 'service' && (
        <>
          <button
            type="button"
            role="menuitem"
            className="context-menu-item"
            onClick={() =>
              openModal({
                kind: 'edit-service',
                groupIndex: t.groupIndex,
                itemIndex: t.itemIndex,
                name: t.name,
                urlLan: t.urlLan,
                urlRemote: t.urlRemote,
                description: t.description,
                icon: stripIconVersion(t.icon),
              })
            }
          >
            <Pencil size={14} />
            <span>编辑服务</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-menu-item is-danger"
            onClick={() =>
              openModal({
                kind: 'delete-service',
                groupIndex: t.groupIndex,
                itemIndex: t.itemIndex,
                name: t.name,
              })
            }
          >
            <Trash2 size={14} />
            <span>删除服务</span>
          </button>
          {linkUrl && (
            <>
              <div className="context-menu-sep" role="separator" />
              <a
                role="menuitem"
                className="context-menu-item"
                href={linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
              >
                <ExternalLink size={14} />
                <span>在新标签页打开</span>
              </a>
              <button
                type="button"
                role="menuitem"
                className="context-menu-item"
                onClick={() => void handleCopy()}
              >
                <Copy size={14} />
                <span>复制链接</span>
              </button>
            </>
          )}
        </>
      )}

      {t.kind === 'service-group' && (
        <>
          <button
            type="button"
            role="menuitem"
            className="context-menu-item"
            onClick={() =>
              openModal({
                kind: 'add-service',
                groupIndex: t.groupIndex,
                groupName: t.name,
              })
            }
          >
            <Plus size={14} />
            <span>添加服务</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-menu-item"
            onClick={() =>
              openModal({
                kind: 'edit-service-group',
                groupIndex: t.groupIndex,
                name: t.name,
              })
            }
          >
            <Pencil size={14} />
            <span>编辑分类名称</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-menu-item"
            onClick={() => openModal({ kind: 'add-service-group' })}
          >
            <FolderPlus size={14} />
            <span>新增分类</span>
          </button>
          <div className="context-menu-sep" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="context-menu-item is-danger"
            onClick={() =>
              openModal({
                kind: 'delete-service-group',
                groupIndex: t.groupIndex,
                name: t.name,
                itemCount: t.itemCount,
              })
            }
          >
            <Trash2 size={14} />
            <span>删除分类</span>
          </button>
        </>
      )}

      {t.kind === 'bookmark' && (
        <>
          <button
            type="button"
            role="menuitem"
            className="context-menu-item"
            onClick={() =>
              openModal({
                kind: 'edit-bookmark',
                groupIndex: t.groupIndex,
                itemIndex: t.itemIndex,
                name: t.name,
                url: t.url,
                icon: stripIconVersion(t.icon),
              })
            }
          >
            <Pencil size={14} />
            <span>编辑书签</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-menu-item is-danger"
            onClick={() =>
              openModal({
                kind: 'delete-bookmark',
                groupIndex: t.groupIndex,
                itemIndex: t.itemIndex,
                name: t.name,
              })
            }
          >
            <Trash2 size={14} />
            <span>删除书签</span>
          </button>
          {linkUrl && (
            <>
              <div className="context-menu-sep" role="separator" />
              <a
                role="menuitem"
                className="context-menu-item"
                href={linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
              >
                <ExternalLink size={14} />
                <span>在新标签页打开</span>
              </a>
              <button
                type="button"
                role="menuitem"
                className="context-menu-item"
                onClick={() => void handleCopy()}
              >
                <Copy size={14} />
                <span>复制链接</span>
              </button>
            </>
          )}
        </>
      )}

      {t.kind === 'bookmark-group' && (
        <>
          <button
            type="button"
            role="menuitem"
            className="context-menu-item"
            onClick={() =>
              openModal({
                kind: 'add-bookmark',
                groupIndex: t.groupIndex,
                groupName: t.name,
              })
            }
          >
            <Plus size={14} />
            <span>添加书签</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-menu-item"
            onClick={() =>
              openModal({
                kind: 'edit-bookmark-group',
                groupIndex: t.groupIndex,
                name: t.name,
              })
            }
          >
            <Pencil size={14} />
            <span>编辑分类名称</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-menu-item"
            onClick={() => openModal({ kind: 'add-bookmark-group' })}
          >
            <FolderPlus size={14} />
            <span>新增书签分类</span>
          </button>
          <div className="context-menu-sep" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="context-menu-item is-danger"
            onClick={() =>
              openModal({
                kind: 'delete-bookmark-group',
                groupIndex: t.groupIndex,
                name: t.name,
                itemCount: t.itemCount,
              })
            }
          >
            <Trash2 size={14} />
            <span>删除分类</span>
          </button>
        </>
      )}

      {t.kind === 'bookmarks-root' && (
        <button
          type="button"
          role="menuitem"
          className="context-menu-item"
          onClick={() => openModal({ kind: 'add-bookmark-group' })}
        >
          <FolderPlus size={14} />
          <span>新增书签分类</span>
        </button>
      )}
    </div>
  );
}

function ActionModalDialog({
  action,
  onClose,
  onSaved,
}: {
  action: ModalAction;
  onClose: () => void;
  onSaved: (nextBootstrap: BootstrapResponse, collapsedChange?: CollapsedChange) => void;
}) {
  const deleting = isDeleteAction(action);

  const [name, setName] = useState('');
  const [urlLan, setUrlLan] = useState('');
  const [urlRemote, setUrlRemote] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('');
  const [url, setUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstInputRef = useRef<HTMLInputElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    return () => {
      const prev = restoreFocusRef.current;
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        prev.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    setError(null);
    setSaving(false);
    if (action.kind === 'edit-service') {
      setName(action.name);
      setUrlLan(action.urlLan);
      setUrlRemote(action.urlRemote);
      setDescription(action.description);
      setIcon(stripIconVersion(action.icon));
      setUrl('');
    } else if (action.kind === 'edit-bookmark') {
      setName(action.name);
      setUrl(action.url);
      setIcon(stripIconVersion(action.icon));
      setUrlLan('');
      setUrlRemote('');
      setDescription('');
    } else if (action.kind === 'edit-service-group' || action.kind === 'edit-bookmark-group') {
      setName(action.name);
      setUrl('');
      setUrlLan('');
      setUrlRemote('');
      setDescription('');
      setIcon('');
    } else {
      setName('');
      setUrl('');
      setUrlLan('');
      setUrlRemote('');
      setDescription('');
      setIcon('');
    }

    const id = window.requestAnimationFrame(() => {
      if (isDeleteAction(action)) {
        confirmBtnRef.current?.focus();
      } else {
        firstInputRef.current?.focus();
        firstInputRef.current?.select();
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [action]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;

    let endpoint = '';
    let payload: Record<string, unknown> = {};
    let collapsedChange: CollapsedChange | undefined;

    if (action.kind === 'delete-service') {
      endpoint = '/api/config/service/delete';
      payload = { group_index: action.groupIndex, item_index: action.itemIndex };
    } else if (action.kind === 'delete-service-group') {
      endpoint = '/api/config/service-group/delete';
      payload = { group_index: action.groupIndex };
      collapsedChange = { type: 'delete', oldName: action.name };
    } else if (action.kind === 'delete-bookmark') {
      endpoint = '/api/config/bookmark/delete';
      payload = { group_index: action.groupIndex, item_index: action.itemIndex };
    } else if (action.kind === 'delete-bookmark-group') {
      endpoint = '/api/config/bookmark-group/delete';
      payload = { group_index: action.groupIndex };
    } else {
      const trimmedName = name.trim();
      const isGroup =
        action.kind === 'edit-service-group' ||
        action.kind === 'add-service-group' ||
        action.kind === 'edit-bookmark-group' ||
        action.kind === 'add-bookmark-group';
      if (!trimmedName) {
        setError(isGroup ? '分类名称不能为空' : '名称不能为空');
        return;
      }

      if (action.kind === 'edit-service' || action.kind === 'add-service') {
        const trimmedLan = urlLan.trim();
        const trimmedRemote = urlRemote.trim();
        if (!trimmedLan && !trimmedRemote) {
          setError('局域网 URL 和远程 URL 至少填写一个');
          return;
        }
        endpoint =
          action.kind === 'edit-service' ? '/api/config/service' : '/api/config/service/add';
        payload = {
          group_index: action.groupIndex,
          ...(action.kind === 'edit-service' ? { item_index: action.itemIndex } : {}),
          name: trimmedName,
          url_lan: trimmedLan,
          url_remote: trimmedRemote,
          description: description.trim(),
          icon: icon.trim(),
        };
      } else if (action.kind === 'edit-service-group') {
        endpoint = '/api/config/service-group';
        payload = { group_index: action.groupIndex, name: trimmedName };
        if (action.name !== trimmedName) {
          collapsedChange = { type: 'rename', oldName: action.name, newName: trimmedName };
        }
      } else if (action.kind === 'add-service-group') {
        endpoint = '/api/config/service-group/add';
        payload = { name: trimmedName };
      } else if (action.kind === 'edit-bookmark' || action.kind === 'add-bookmark') {
        const trimmedUrl = url.trim();
        if (!trimmedUrl) {
          setError('URL 不能为空');
          return;
        }
        endpoint =
          action.kind === 'edit-bookmark' ? '/api/config/bookmark' : '/api/config/bookmark/add';
        payload = {
          group_index: action.groupIndex,
          ...(action.kind === 'edit-bookmark' ? { item_index: action.itemIndex } : {}),
          name: trimmedName,
          url: trimmedUrl,
          icon: icon.trim(),
        };
      } else if (action.kind === 'edit-bookmark-group') {
        endpoint = '/api/config/bookmark-group';
        payload = { group_index: action.groupIndex, name: trimmedName };
      } else {
        endpoint = '/api/config/bookmark-group/add';
        payload = { name: trimmedName };
      }
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'nook',
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        window.location.reload();
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.bootstrap) {
        setError(data?.error || `操作失败（HTTP ${res.status}）`);
        setSaving(false);
        return;
      }
      onSaved(data.bootstrap as BootstrapResponse, collapsedChange);
      onClose();
    } catch {
      setError('网络请求失败，请重试');
      setSaving(false);
    }
  };

  const title = getModalTitle(action);
  const isServiceForm = action.kind === 'edit-service' || action.kind === 'add-service';
  const isBookmarkForm = action.kind === 'edit-bookmark' || action.kind === 'add-bookmark';
  const isGroupForm =
    action.kind === 'edit-service-group' ||
    action.kind === 'add-service-group' ||
    action.kind === 'edit-bookmark-group' ||
    action.kind === 'add-bookmark-group';

  return (
    <>
      <div
        className="edit-modal-scrim"
        onClick={() => {
          if (!saving) onClose();
        }}
      />
      <div
        className="edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-edit-title"
      >
        <div className="edit-modal-head">
          <h2 id="quick-edit-title" className="edit-modal-title">
            {title}
          </h2>
          <button
            type="button"
            className="drawer-close"
            aria-label="关闭"
            disabled={saving}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <form className="edit-modal-form" onSubmit={handleSubmit}>
          {deleting ? (
            <p className="edit-confirm-text">
              {(action.kind === 'delete-service-group' ||
                action.kind === 'delete-bookmark-group') &&
              action.itemCount > 0 ? (
                <>
                  确定要删除分类「<strong>{action.name}</strong>」吗？将同时删除该分类下的{' '}
                  <strong>{action.itemCount}</strong> 项，此操作不可撤销。
                </>
              ) : action.kind === 'delete-service-group' ||
                action.kind === 'delete-bookmark-group' ? (
                <>
                  确定要删除空分类「<strong>{action.name}</strong>」吗？
                </>
              ) : (
                <>
                  确定要删除「<strong>{action.name}</strong>」吗？此操作将直接更新配置文件。
                </>
              )}
            </p>
          ) : (
            <>
              <label className="edit-field">
                <span className="edit-label">{isGroupForm ? '分类名称' : '名称'}</span>
                <input
                  ref={firstInputRef}
                  type="text"
                  className="edit-input"
                  value={name}
                  placeholder={isGroupForm ? '例如：影音与自动化' : undefined}
                  onChange={(e) => setName(e.currentTarget.value)}
                  disabled={saving}
                  required
                />
              </label>

              {isServiceForm && (
                <>
                  <label className="edit-field">
                    <span className="edit-label">局域网 URL</span>
                    <input
                      type="url"
                      className="edit-input"
                      value={urlLan}
                      placeholder="http://192.168.1.10:8080"
                      onChange={(e) => setUrlLan(e.currentTarget.value)}
                      disabled={saving}
                    />
                  </label>

                  <label className="edit-field">
                    <span className="edit-label">远程 URL</span>
                    <input
                      type="url"
                      className="edit-input"
                      value={urlRemote}
                      placeholder="https://service.example.com"
                      onChange={(e) => setUrlRemote(e.currentTarget.value)}
                      disabled={saving}
                    />
                  </label>

                  <p className="edit-hint">局域网 URL 和远程 URL 至少填写一个</p>

                  <label className="edit-field">
                    <span className="edit-label">简介（可选）</span>
                    <input
                      type="text"
                      className="edit-input"
                      value={description}
                      placeholder="简短说明"
                      onChange={(e) => setDescription(e.currentTarget.value)}
                      disabled={saving}
                    />
                  </label>

                  <label className="edit-field">
                    <span className="edit-label">图标（可选）</span>
                    <input
                      type="text"
                      className="edit-input"
                      value={icon}
                      placeholder="/icons/app.svg 或 https://..."
                      onChange={(e) => setIcon(e.currentTarget.value)}
                      disabled={saving}
                    />
                  </label>
                </>
              )}

              {isBookmarkForm && (
                <>
                  <label className="edit-field">
                    <span className="edit-label">URL</span>
                    <input
                      type="url"
                      className="edit-input"
                      value={url}
                      placeholder="https://example.com"
                      onChange={(e) => setUrl(e.currentTarget.value)}
                      disabled={saving}
                      required
                    />
                  </label>

                  <label className="edit-field">
                    <span className="edit-label">图标（可选）</span>
                    <input
                      type="text"
                      className="edit-input"
                      value={icon}
                      placeholder="/icons/site.svg 或 https://..."
                      onChange={(e) => setIcon(e.currentTarget.value)}
                      disabled={saving}
                    />
                  </label>
                </>
              )}
            </>
          )}

          {error && (
            <p className="edit-error" role="alert">
              {error}
            </p>
          )}

          <div className="edit-modal-actions">
            <button
              type="button"
              className="edit-btn"
              disabled={saving}
              onClick={onClose}
            >
              取消
            </button>
            <button
              ref={confirmBtnRef}
              type="submit"
              className={`edit-btn${deleting ? ' edit-btn-danger' : ' edit-btn-primary'}`}
              disabled={saving}
            >
              {deleting ? (saving ? '删除中…' : '确认删除') : saving ? '保存中…' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}

export function QuickEditOverlay({
  menu,
  modal,
  onCloseMenu,
  onStartModal,
  onCloseModal,
  onSaved,
  onNotify,
}: QuickEditOverlayProps) {
  return (
    <>
      {menu && (
        <ContextMenuPopup
          menu={menu}
          onClose={onCloseMenu}
          onStartModal={onStartModal}
          onNotify={onNotify}
        />
      )}
      {modal && (
        <ActionModalDialog
          action={modal}
          onClose={onCloseModal}
          onSaved={onSaved}
        />
      )}
    </>
  );
}
