import { memo, useEffect, useRef, useState } from 'react';
import { ChevronDown, Globe, MoreHorizontal, Plus } from 'lucide-react';
import type {
  DockerContainer,
  KomariNodeEntry,
  NetworkMode,
  ServiceGroup,
  ServiceItem,
} from '../types';
import { formatShortHost, resolveServiceUrl } from '../lib/network';
import { formatDockerStatus } from '../lib/dockerFormat';
import { createLongPressHandlers } from '../lib/longPress';

interface ServiceGridProps {
  groups: ServiceGroup[];
  mode: NetworkMode;
  openInNewTab: boolean;
  containersByName: Map<string, DockerContainer>;
  dockerStatsFresh?: boolean;
  komariNodes: Record<string, KomariNodeEntry>;
  collapsed: Record<string, boolean>;
  onToggleCollapse: (key: string) => void;
  onServiceContextMenu?: (
    x: number,
    y: number,
    groupIndex: number,
    itemIndex: number,
    item: ServiceItem,
    activeUrl: string
  ) => void;
  onGroupContextMenu?: (
    x: number,
    y: number,
    groupIndex: number,
    group: ServiceGroup
  ) => void;
  onAddService?: (groupIndex: number, groupName: string) => void;
  onAddServiceGroup?: () => void;
}

function parsePct(pctStr?: string): number {
  if (!pctStr) return 0;
  const n = Number.parseFloat(pctStr.replace('%', ''));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
}

function ServiceIcon({
  src,
  eager,
  status,
  statusTitle,
}: {
  src?: string;
  eager?: boolean;
  status?: 'ok' | 'err';
  statusTitle?: string;
}) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setFailed(false);
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) {
      setFailed(true);
    }
  }, [src]);

  return (
    <span className="service-icon-wrap">
      <span className="service-icon-box" aria-hidden="true">
        {!src || failed ? (
          <Globe size={18} style={{ color: 'var(--ink-2)' }} />
        ) : (
          <img
            ref={imgRef}
            src={src}
            alt=""
            width={36}
            height={36}
            decoding="async"
            loading={eager ? 'eager' : 'lazy'}
            onError={() => setFailed(true)}
          />
        )}
      </span>
      {status && (
        <span
          className={`service-icon-dot${status === 'err' ? ' err' : ''}`}
          title={statusTitle}
        />
      )}
    </span>
  );
}

function VpsFlag({ src, eager }: { src?: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setFailed(false);
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) {
      setFailed(true);
    }
  }, [src]);

  if (!src || failed) return null;
  return (
    <img
      ref={imgRef}
      src={src}
      alt=""
      width={22}
      height={16}
      decoding="async"
      className="vps-flag"
      loading={eager ? 'eager' : 'lazy'}
      onError={() => setFailed(true)}
    />
  );
}

function ModeBadge({
  usedMode,
  isFallback,
}: {
  usedMode: NetworkMode;
  isFallback: boolean;
}) {
  const label = usedMode === 'lan' ? '局域网' : '远程';
  return (
    <span
      className={`service-badge-mode${isFallback ? ' is-fallback' : ''}`}
      title={
        isFallback
          ? `未填写${usedMode === 'lan' ? '远程' : '局域网'}地址，回退使用${label}地址`
          : `使用${label}地址`
      }
    >
      {label}
    </span>
  );
}

function VpsNodeCard({
  item,
  node,
  mode,
  openInNewTab,
  eager,
  groupIndex,
  itemIndex,
  onContextMenu,
}: {
  item: ServiceItem;
  eager?: boolean;
  node?: KomariNodeEntry;
  mode: NetworkMode;
  openInNewTab: boolean;
  groupIndex: number;
  itemIndex: number;
  onContextMenu?: (
    x: number,
    y: number,
    groupIndex: number,
    itemIndex: number,
    item: ServiceItem,
    activeUrl: string
  ) => void;
}) {
  const { url, usedMode, isFallback } = resolveServiceUrl(item, mode);
  const pct = parsePct(node?.pct);
  const online = node ? node.online !== false && node.used !== '离线' : undefined;
  const level = pct >= 90 ? ' danger' : pct >= 70 ? ' warn' : '';
  const longPress = onContextMenu
    ? createLongPressHandlers((x, y) => onContextMenu(x, y, groupIndex, itemIndex, item, url))
    : undefined;

  return (
    <div className="service-card-wrap">
      <a
        className="vps-card glass-surface"
        href={url}
        target={openInNewTab ? '_blank' : undefined}
        rel={openInNewTab ? 'noopener noreferrer' : undefined}
        title={url}
        onContextMenu={
          onContextMenu
            ? (e) => {
                if (e.shiftKey) return;
                e.preventDefault();
                onContextMenu(e.clientX, e.clientY, groupIndex, itemIndex, item, url);
              }
            : undefined
        }
        {...longPress}
      >
        <div className="vps-top">
          <div className="vps-id">
            <VpsFlag src={item.icon} eager={eager} />
            <span className="vps-name">{item.name}</span>
            <span
              className={`status-dot${online === false ? ' err' : online === undefined ? ' muted' : ''}`}
              title={online === false ? '离线' : online === true ? '在线' : '暂无状态'}
            />
          </div>
          <span className="service-meta">
            <ModeBadge usedMode={usedMode} isFallback={isFallback} />
          </span>
        </div>

        {item.description && <div className="vps-sub">{item.description}</div>}

        {node && (
          <>
            <div className="bar-track">
              <div
                className={`bar-fill${level}`}
                style={{ transform: `scaleX(${(node.pct && node.pct !== '--' ? pct : 0) / 100})` }}
              />
            </div>

            <div className="vps-stats">
              <span>
                已用 <strong>{node.used}</strong>
              </span>
              <strong className={`vps-pct${level}`}>{node.pct}</strong>
            </div>
          </>
        )}
      </a>

      {onContextMenu && (
        <button
          type="button"
          className="card-more-btn"
          aria-label={`${item.name} 更多操作`}
          aria-haspopup="menu"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            onContextMenu(rect.right, rect.bottom + 4, groupIndex, itemIndex, item, url);
          }}
        >
          <MoreHorizontal size={14} />
        </button>
      )}
    </div>
  );
}

export const ServiceGrid = memo(function ServiceGrid({
  groups,
  mode,
  openInNewTab,
  containersByName,
  dockerStatsFresh,
  komariNodes,
  collapsed,
  onToggleCollapse,
  onServiceContextMenu,
  onGroupContextMenu,
  onAddService,
  onAddServiceGroup,
}: ServiceGridProps) {
  if (groups.length === 0) {
    return (
      <div className="empty-state">
        <p>暂无配置的服务分组。</p>
        {onAddServiceGroup && (
          <button
            type="button"
            className="edit-btn edit-btn-primary"
            onClick={onAddServiceGroup}
          >
            <Plus size={14} />
            <span>新建分类</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="groups-stack">
      {groups.map((grp, idx) => {
        // First expanded group is above the fold: its icons load eagerly.
        const eagerGroup = idx === groups.findIndex((g) => !collapsed[g.name]);
        const colClass =
          grp.columns && grp.columns >= 2 && grp.columns <= 6
            ? `cols-${grp.columns}`
            : '';
        const isCollapsed = Boolean(collapsed[grp.name]);
        const groupLongPress = onGroupContextMenu
          ? createLongPressHandlers((x, y) => onGroupContextMenu(x, y, idx, grp))
          : undefined;

        return (
          <section
            key={`${grp.name}-${idx}`}
            id={`group-${idx}`}
            className={`service-group-section${grp.layout === 'vps' ? ' service-group-vps' : ''}${isCollapsed ? ' is-collapsed' : ''}`}
          >
            <div className="section-header">
              <button
                type="button"
                className={`section-toggle${isCollapsed ? ' collapsed' : ''}`}
                aria-expanded={!isCollapsed}
                onClick={() => onToggleCollapse(grp.name)}
                onContextMenu={
                  onGroupContextMenu
                    ? (e) => {
                        if (e.shiftKey) return;
                        e.preventDefault();
                        onGroupContextMenu(e.clientX, e.clientY, idx, grp);
                      }
                    : undefined
                }
                {...groupLongPress}
              >
                <ChevronDown size={14} className="section-chevron" />
                <span className="section-title">{grp.name}</span>
                <span className="section-count">{grp.items.length}</span>
              </button>

              {(onAddService || onGroupContextMenu) && (
                <div className="section-actions">
                  {onAddService && (
                    <button
                      type="button"
                      className="section-action-btn"
                      aria-label={`添加服务到 ${grp.name}`}
                      title="添加服务"
                      onClick={() => onAddService(idx, grp.name)}
                    >
                      <Plus size={14} />
                    </button>
                  )}
                  {onGroupContextMenu && (
                    <button
                      type="button"
                      className="section-action-btn"
                      aria-label={`${grp.name} 分类操作`}
                      aria-haspopup="menu"
                      title="分类操作"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        onGroupContextMenu(rect.right, rect.bottom + 4, idx, grp);
                      }}
                    >
                      <MoreHorizontal size={14} />
                    </button>
                  )}
                </div>
              )}
            </div>

            {!isCollapsed &&
              (grp.items.length === 0 ? (
                <div className="empty-group-bar">
                  <span>该分类暂无服务</span>
                  {onAddService && (
                    <button
                      type="button"
                      className="empty-group-btn"
                      onClick={() => onAddService(idx, grp.name)}
                    >
                      <Plus size={13} />
                      <span>添加服务</span>
                    </button>
                  )}
                </div>
              ) : grp.layout === 'vps' ? (
                <div className={`service-grid vps-grid ${colClass || 'cols-5'}`}>
                  {grp.items.map((item, itemIdx) => (
                    <VpsNodeCard
                      eager={eagerGroup && itemIdx < 12}
                      key={`${item.name}-${itemIdx}`}
                      item={item}
                      node={item.komari_key ? komariNodes[item.komari_key] : undefined}
                      mode={mode}
                      openInNewTab={openInNewTab}
                      groupIndex={idx}
                      itemIndex={itemIdx}
                      onContextMenu={onServiceContextMenu}
                    />
                  ))}
                </div>
              ) : (
                <div className={`service-grid ${colClass}`}>
                  {grp.items.map((item, itemIdx) => {
                    const { url, usedMode, isFallback } = resolveServiceUrl(item, mode);
                    const container = item.container
                      ? containersByName.get(item.container.toLowerCase())
                      : undefined;
                    const isRunning = container?.state === 'running';
                    const containerTitle = container
                      ? isRunning
                        ? dockerStatsFresh
                          ? `${container.name}: CPU ${Number.isFinite(container.cpu_pct) ? container.cpu_pct.toFixed(1) : '--'}% · ${Math.round(container.mem_mb)}MB`
                          : `${container.name}: ${formatDockerStatus(container.status)}`
                        : `${container.name}: ${formatDockerStatus(container.status)}`
                      : undefined;
                    const cardLongPress = onServiceContextMenu
                      ? createLongPressHandlers((x, y) =>
                          onServiceContextMenu(x, y, idx, itemIdx, item, url)
                        )
                      : undefined;

                    return (
                      <div key={`${item.name}-${itemIdx}`} className="service-card-wrap">
                        <a
                          className="service-card glass-surface"
                          href={url}
                          target={openInNewTab ? '_blank' : undefined}
                          rel={openInNewTab ? 'noopener noreferrer' : undefined}
                          aria-label={`${item.name}${item.description ? ` — ${item.description}` : ''}`}
                          data-tooltip={item.name}
                          title={`${item.name}${item.description ? ` — ${item.description}` : ''} (${formatShortHost(url)})`}
                          onContextMenu={
                            onServiceContextMenu
                              ? (e) => {
                                  if (e.shiftKey) return;
                                  e.preventDefault();
                                  onServiceContextMenu(e.clientX, e.clientY, idx, itemIdx, item, url);
                                }
                              : undefined
                          }
                          {...cardLongPress}
                        >
                          <ServiceIcon
                            src={item.icon}
                            eager={eagerGroup && itemIdx < 12}
                            status={container ? (isRunning ? 'ok' : 'err') : undefined}
                            statusTitle={containerTitle}
                          />
                          <div className="service-body">
                            <div className="service-title-row">
                              <span className="service-title">{item.name}</span>
                            </div>
                            {item.description && (
                              <span className="service-desc">{item.description}</span>
                            )}
                          </div>

                          <span className="service-meta">
                            <ModeBadge usedMode={usedMode} isFallback={isFallback} />
                            {container ? (
                              <span
                                className={`status-dot${isRunning ? '' : ' err'}`}
                                title={containerTitle}
                              />
                            ) : null}
                          </span>
                        </a>

                        {onServiceContextMenu && (
                          <button
                            type="button"
                            className="card-more-btn"
                            aria-label={`${item.name} 更多操作`}
                            aria-haspopup="menu"
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              onServiceContextMenu(
                                rect.right,
                                rect.bottom + 4,
                                idx,
                                itemIdx,
                                item,
                                url
                              );
                            }}
                          >
                            <MoreHorizontal size={14} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
          </section>
        );
      })}
    </div>
  );
});
