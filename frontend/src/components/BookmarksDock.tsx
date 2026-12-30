import { memo, useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import type { BookmarkGroup, BookmarkItem } from '../types';
import { createLongPressHandlers } from '../lib/longPress';

interface BookmarksDockProps {
  groups: BookmarkGroup[];
  openInNewTab: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onBookmarksRootContextMenu?: (x: number, y: number) => void;
  onBookmarkContextMenu?: (
    x: number,
    y: number,
    groupIndex: number,
    itemIndex: number,
    item: BookmarkItem
  ) => void;
  onBookmarkGroupContextMenu?: (
    x: number,
    y: number,
    groupIndex: number,
    group: BookmarkGroup
  ) => void;
  onAddBookmark?: (groupIndex: number, groupName: string) => void;
  onAddBookmarkGroup?: () => void;
}

function BookmarkIcon({ src }: { src?: string }) {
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
      width={15}
      height={15}
      decoding="async"
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export const BookmarksDock = memo(function BookmarksDock({
  groups,
  openInNewTab,
  collapsed,
  onToggleCollapse,
  onBookmarksRootContextMenu,
  onBookmarkContextMenu,
  onBookmarkGroupContextMenu,
  onAddBookmark,
  onAddBookmarkGroup,
}: BookmarksDockProps) {
  const totalCount = groups.reduce((sum, g) => sum + g.items.length, 0);
  const rootLongPress = onBookmarksRootContextMenu
    ? createLongPressHandlers((x, y) => onBookmarksRootContextMenu(x, y))
    : undefined;

  return (
    <section id="bookmarks-section" aria-label="常用书签">
      <div className="section-header">
        <button
          type="button"
          className={`section-toggle${collapsed ? ' collapsed' : ''}`}
          aria-expanded={!collapsed}
          onClick={onToggleCollapse}
          onContextMenu={
            onBookmarksRootContextMenu
              ? (e) => {
                  if (e.shiftKey) return;
                  e.preventDefault();
                  onBookmarksRootContextMenu(e.clientX, e.clientY);
                }
              : undefined
          }
          {...rootLongPress}
        >
          <ChevronDown size={14} className="section-chevron" />
          <span className="section-title">常用书签</span>
          <span className="section-count">{totalCount}</span>
        </button>

        {onAddBookmarkGroup && (
          <div className="section-actions">
            <button
              type="button"
              className="section-action-btn"
              aria-label="新增书签分类"
              title="新增书签分类"
              onClick={onAddBookmarkGroup}
            >
              <Plus size={14} />
            </button>
          </div>
        )}
      </div>

      {!collapsed &&
        (groups.length === 0 ? (
          <div className="bookmarks-tray glass-surface bookmarks-empty-bar">
            <span>暂无书签分类</span>
            {onAddBookmarkGroup && (
              <button
                type="button"
                className="empty-group-btn"
                onClick={onAddBookmarkGroup}
              >
                <Plus size={13} />
                <span>新增书签分类</span>
              </button>
            )}
          </div>
        ) : (
          <footer className="bookmarks-tray glass-surface">
            {groups.map((grp, grpIdx) => {
              const grpLongPress = onBookmarkGroupContextMenu
                ? createLongPressHandlers((x, y) => onBookmarkGroupContextMenu(x, y, grpIdx, grp))
                : undefined;

              return (
                <div key={`${grp.name}-${grpIdx}`} className="bookmark-row">
                  <button
                    type="button"
                    className="bookmark-row-label"
                    aria-label={`${grp.name} 书签分类操作`}
                    aria-haspopup="menu"
                    onClick={
                      onBookmarkGroupContextMenu
                        ? (e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            onBookmarkGroupContextMenu(rect.left, rect.bottom + 4, grpIdx, grp);
                          }
                        : undefined
                    }
                    onContextMenu={
                      onBookmarkGroupContextMenu
                        ? (e) => {
                            if (e.shiftKey) return;
                            e.preventDefault();
                            onBookmarkGroupContextMenu(e.clientX, e.clientY, grpIdx, grp);
                          }
                        : undefined
                    }
                    {...grpLongPress}
                  >
                    {grp.name}
                  </button>
                  <div className="bookmark-row-items">
                    {grp.items.length === 0 ? (
                      <span className="bookmark-empty-hint">
                        <span>暂无书签</span>
                        {onAddBookmark && (
                          <button
                            type="button"
                            className="empty-group-btn"
                            onClick={() => onAddBookmark(grpIdx, grp.name)}
                          >
                            <Plus size={13} />
                            <span>添加书签</span>
                          </button>
                        )}
                      </span>
                    ) : (
                      <>
                        {grp.items.map((item, itemIdx) => {
                          const itemLongPress = onBookmarkContextMenu
                            ? createLongPressHandlers((x, y) =>
                                onBookmarkContextMenu(x, y, grpIdx, itemIdx, item)
                              )
                            : undefined;

                          return (
                            <a
                              key={`${grp.name}-${item.name}-${itemIdx}`}
                              className="bookmark-pill"
                              href={item.url}
                              target={openInNewTab ? '_blank' : undefined}
                              rel={openInNewTab ? 'noopener noreferrer' : undefined}
                              title={item.url}
                              onContextMenu={
                                onBookmarkContextMenu
                                  ? (e) => {
                                      if (e.shiftKey) return;
                                      e.preventDefault();
                                      onBookmarkContextMenu(e.clientX, e.clientY, grpIdx, itemIdx, item);
                                    }
                                  : undefined
                              }
                              {...itemLongPress}
                            >
                              <BookmarkIcon src={item.icon} />
                              <span>{item.name}</span>
                            </a>
                          );
                        })}
                        {onAddBookmark && (
                          <button
                            type="button"
                            className="bookmark-add-btn"
                            aria-label={`添加书签到 ${grp.name}`}
                            title="添加书签"
                            onClick={() => onAddBookmark(grpIdx, grp.name)}
                          >
                            <Plus size={13} />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </footer>
        ))}
    </section>
  );
});
