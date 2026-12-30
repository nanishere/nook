package config

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"syscall"

	"gopkg.in/yaml.v3"
)

var (
	ErrInvalidInput = errors.New("invalid input")
	ErrNotFound     = errors.New("item not found")
)

func validateHTTPURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	u, err := url.Parse(trimmed)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return "", fmt.Errorf("%w: URL 必须为有效的 http/https 地址", ErrInvalidInput)
	}
	return trimmed, nil
}

func validateIcon(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	if strings.HasPrefix(trimmed, "/icons/") {
		base, _, _ := strings.Cut(trimmed, "?")
		clean := filepath.ToSlash(filepath.Clean(base))
		if !strings.HasPrefix(clean, "/icons/") || clean == "/icons/" || strings.Contains(clean, "..") {
			return "", fmt.Errorf("%w: 本地图标路径必须位于 /icons/ 下", ErrInvalidInput)
		}
		return clean, nil
	}
	u, err := url.Parse(trimmed)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return "", fmt.Errorf("%w: 图标须为 /icons/... 路径或有效的 http/https URL", ErrInvalidInput)
	}
	return trimmed, nil
}

func loadYAMLDoc(path string) (*yaml.Node, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var doc yaml.Node
	if err := yaml.Unmarshal(raw, &doc); err != nil {
		return nil, fmt.Errorf("parse %s: %w", path, err)
	}
	if doc.Kind != yaml.DocumentNode || len(doc.Content) == 0 {
		return nil, fmt.Errorf("%w: invalid YAML document", ErrInvalidInput)
	}
	return &doc, nil
}

func loadOrCreateGroupsDoc(path string) (*yaml.Node, *yaml.Node, error) {
	doc, err := loadYAMLDoc(path)
	if err != nil {
		if !os.IsNotExist(err) {
			return nil, nil, err
		}
		groups := &yaml.Node{
			Kind: yaml.SequenceNode,
			Tag:  "!!seq",
		}
		root := &yaml.Node{
			Kind: yaml.MappingNode,
			Tag:  "!!map",
			Content: []*yaml.Node{
				{Kind: yaml.ScalarNode, Tag: "!!str", Value: "groups"},
				groups,
			},
		}
		doc = &yaml.Node{
			Kind:    yaml.DocumentNode,
			Content: []*yaml.Node{root},
		}
		return doc, groups, nil
	}
	root := doc.Content[0]
	if root.Kind != yaml.MappingNode {
		return nil, nil, fmt.Errorf("%w: YAML root must be a mapping", ErrInvalidInput)
	}
	groups, _ := findMapValue(root, "groups")
	if groups == nil {
		groups = &yaml.Node{Kind: yaml.SequenceNode, Tag: "!!seq"}
		root.Content = append(root.Content,
			&yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: "groups"},
			groups,
		)
	} else if groups.Kind != yaml.SequenceNode {
		return nil, nil, fmt.Errorf("%w: groups must be a sequence", ErrInvalidInput)
	}
	return doc, groups, nil
}

func findMapValue(mapping *yaml.Node, key string) (*yaml.Node, int) {
	if mapping == nil || mapping.Kind != yaml.MappingNode {
		return nil, -1
	}
	for i := 0; i+1 < len(mapping.Content); i += 2 {
		if mapping.Content[i].Value == key {
			return mapping.Content[i+1], i
		}
	}
	return nil, -1
}

func getGroupsSeq(doc *yaml.Node) (*yaml.Node, error) {
	root := doc.Content[0]
	if root.Kind != yaml.MappingNode {
		return nil, fmt.Errorf("%w: YAML root must be a mapping", ErrInvalidInput)
	}
	groups, _ := findMapValue(root, "groups")
	if groups == nil || groups.Kind != yaml.SequenceNode {
		return nil, fmt.Errorf("%w: groups not found", ErrNotFound)
	}
	return groups, nil
}

func ensureItemsSeq(group *yaml.Node) (*yaml.Node, error) {
	if group == nil || group.Kind != yaml.MappingNode {
		return nil, fmt.Errorf("%w: group is not a mapping", ErrInvalidInput)
	}
	items, _ := findMapValue(group, "items")
	if items == nil {
		items = &yaml.Node{Kind: yaml.SequenceNode, Tag: "!!seq"}
		group.Content = append(group.Content,
			&yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: "items"},
			items,
		)
		return items, nil
	}
	if items.Kind != yaml.SequenceNode {
		return nil, fmt.Errorf("%w: items must be a sequence", ErrInvalidInput)
	}
	return items, nil
}

func setMapScalar(mapping *yaml.Node, key, val string) {
	if existing, _ := findMapValue(mapping, key); existing != nil {
		existing.Kind = yaml.ScalarNode
		existing.Tag = "!!str"
		existing.Value = val
		return
	}
	mapping.Content = append(mapping.Content,
		&yaml.Node{
			Kind:  yaml.ScalarNode,
			Tag:   "!!str",
			Value: key,
		},
		&yaml.Node{
			Kind:  yaml.ScalarNode,
			Tag:   "!!str",
			Style: yaml.DoubleQuotedStyle,
			Value: val,
		},
	)
}

func setOrDeleteMapScalar(mapping *yaml.Node, key, val string) {
	if val == "" {
		deleteMapKey(mapping, key)
	} else {
		setMapScalar(mapping, key, val)
	}
}

func deleteMapKey(mapping *yaml.Node, key string) {
	_, idx := findMapValue(mapping, key)
	if idx < 0 {
		return
	}
	mapping.Content = append(mapping.Content[:idx], mapping.Content[idx+2:]...)
}

func writeYAMLAtomic(path string, doc *yaml.Node) error {
	dir := filepath.Dir(path)
	perm := os.FileMode(0o644)
	if info, err := os.Stat(path); err == nil {
		perm = info.Mode().Perm()
	}

	var buf strings.Builder
	enc := yaml.NewEncoder(&buf)
	enc.SetIndent(2)
	if err := enc.Encode(doc); err != nil {
		_ = enc.Close()
		return err
	}
	if err := enc.Close(); err != nil {
		return err
	}
	data := []byte(buf.String())

	tmp, err := os.CreateTemp(dir, ".nook-*.tmp")
	if err != nil {
		return os.WriteFile(path, data, perm)
	}
	tmpName := tmp.Name()
	cleanup := true
	defer func() {
		if cleanup {
			_ = os.Remove(tmpName)
		}
	}()

	if err := tmp.Chmod(perm); err != nil {
		_ = tmp.Close()
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmpName, path); err != nil {
		if errors.Is(err, syscall.EXDEV) || errors.Is(err, syscall.EBUSY) || errors.Is(err, syscall.EPERM) {
			return os.WriteFile(path, data, perm)
		}
		return err
	}
	cleanup = false
	return nil
}

func (s *Store) UpdateService(groupIdx, itemIdx int, name, urlLAN, urlRemote, description, icon string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("%w: 名称不能为空", ErrInvalidInput)
	}
	cleanLAN, err := validateHTTPURL(urlLAN)
	if err != nil {
		return err
	}
	cleanRemote, err := validateHTTPURL(urlRemote)
	if err != nil {
		return err
	}
	if cleanLAN == "" && cleanRemote == "" {
		return fmt.Errorf("%w: 局域网 URL 和远程 URL 至少填写一个", ErrInvalidInput)
	}
	cleanIcon, err := validateIcon(icon)
	if err != nil {
		return err
	}
	cleanDesc := strings.TrimSpace(description)

	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "services.yaml")
	doc, err := loadYAMLDoc(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		return err
	}
	groups, err := getGroupsSeq(doc)
	if err != nil {
		return err
	}
	if groupIdx < 0 || groupIdx >= len(groups.Content) {
		return fmt.Errorf("%w: service group index out of range", ErrNotFound)
	}
	items, _ := findMapValue(groups.Content[groupIdx], "items")
	if items == nil || items.Kind != yaml.SequenceNode || itemIdx < 0 || itemIdx >= len(items.Content) {
		return fmt.Errorf("%w: service item index out of range", ErrNotFound)
	}
	item := items.Content[itemIdx]
	if item.Kind != yaml.MappingNode {
		return fmt.Errorf("%w: service item is not a mapping", ErrInvalidInput)
	}

	setMapScalar(item, "name", name)
	setOrDeleteMapScalar(item, "url_lan", cleanLAN)
	setOrDeleteMapScalar(item, "url_remote", cleanRemote)
	setOrDeleteMapScalar(item, "description", cleanDesc)
	setOrDeleteMapScalar(item, "icon", cleanIcon)

	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}

func (s *Store) AddService(groupIdx int, name, urlLAN, urlRemote, description, icon string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("%w: 名称不能为空", ErrInvalidInput)
	}
	cleanLAN, err := validateHTTPURL(urlLAN)
	if err != nil {
		return err
	}
	cleanRemote, err := validateHTTPURL(urlRemote)
	if err != nil {
		return err
	}
	if cleanLAN == "" && cleanRemote == "" {
		return fmt.Errorf("%w: 局域网 URL 和远程 URL 至少填写一个", ErrInvalidInput)
	}
	cleanIcon, err := validateIcon(icon)
	if err != nil {
		return err
	}
	cleanDesc := strings.TrimSpace(description)

	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "services.yaml")
	doc, err := loadYAMLDoc(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		return err
	}
	groups, err := getGroupsSeq(doc)
	if err != nil {
		return err
	}
	if groupIdx < 0 || groupIdx >= len(groups.Content) {
		return fmt.Errorf("%w: service group index out of range", ErrNotFound)
	}
	items, err := ensureItemsSeq(groups.Content[groupIdx])
	if err != nil {
		return err
	}

	item := &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
	setMapScalar(item, "name", name)
	setOrDeleteMapScalar(item, "icon", cleanIcon)
	setOrDeleteMapScalar(item, "description", cleanDesc)
	setOrDeleteMapScalar(item, "url_remote", cleanRemote)
	setOrDeleteMapScalar(item, "url_lan", cleanLAN)
	items.Content = append(items.Content, item)

	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}

func (s *Store) DeleteService(groupIdx, itemIdx int) error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "services.yaml")
	doc, err := loadYAMLDoc(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		return err
	}
	groups, err := getGroupsSeq(doc)
	if err != nil {
		return err
	}
	if groupIdx < 0 || groupIdx >= len(groups.Content) {
		return fmt.Errorf("%w: service group index out of range", ErrNotFound)
	}
	items, _ := findMapValue(groups.Content[groupIdx], "items")
	if items == nil || items.Kind != yaml.SequenceNode || itemIdx < 0 || itemIdx >= len(items.Content) {
		return fmt.Errorf("%w: service item index out of range", ErrNotFound)
	}
	items.Content = append(items.Content[:itemIdx], items.Content[itemIdx+1:]...)

	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}

func (s *Store) UpdateServiceGroup(groupIdx int, name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("%w: 分类名称不能为空", ErrInvalidInput)
	}

	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "services.yaml")
	doc, err := loadYAMLDoc(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		return err
	}
	groups, err := getGroupsSeq(doc)
	if err != nil {
		return err
	}
	if groupIdx < 0 || groupIdx >= len(groups.Content) {
		return fmt.Errorf("%w: service group index out of range", ErrNotFound)
	}
	grp := groups.Content[groupIdx]
	if grp.Kind != yaml.MappingNode {
		return fmt.Errorf("%w: service group is not a mapping", ErrInvalidInput)
	}

	setMapScalar(grp, "name", name)
	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}

func (s *Store) AddServiceGroup(name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("%w: 分类名称不能为空", ErrInvalidInput)
	}

	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "services.yaml")
	doc, groups, err := loadOrCreateGroupsDoc(path)
	if err != nil {
		return err
	}

	grp := &yaml.Node{
		Kind: yaml.MappingNode,
		Tag:  "!!map",
		Content: []*yaml.Node{
			{Kind: yaml.ScalarNode, Tag: "!!str", Value: "name"},
			{Kind: yaml.ScalarNode, Tag: "!!str", Style: yaml.DoubleQuotedStyle, Value: name},
			{Kind: yaml.ScalarNode, Tag: "!!str", Value: "items"},
			{Kind: yaml.SequenceNode, Tag: "!!seq"},
		},
	}
	groups.Content = append(groups.Content, grp)

	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}

func (s *Store) DeleteServiceGroup(groupIdx int) error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "services.yaml")
	doc, err := loadYAMLDoc(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		return err
	}
	groups, err := getGroupsSeq(doc)
	if err != nil {
		return err
	}
	if groupIdx < 0 || groupIdx >= len(groups.Content) {
		return fmt.Errorf("%w: service group index out of range", ErrNotFound)
	}
	groups.Content = append(groups.Content[:groupIdx], groups.Content[groupIdx+1:]...)

	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}

func (s *Store) UpdateBookmark(groupIdx, itemIdx int, name, rawURL, icon string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("%w: 名称不能为空", ErrInvalidInput)
	}
	cleanURL, err := validateHTTPURL(rawURL)
	if err != nil {
		return err
	}
	if cleanURL == "" {
		return fmt.Errorf("%w: URL 不能为空", ErrInvalidInput)
	}
	cleanIcon, err := validateIcon(icon)
	if err != nil {
		return err
	}

	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "bookmarks.yaml")
	doc, err := loadYAMLDoc(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		return err
	}
	groups, err := getGroupsSeq(doc)
	if err != nil {
		return err
	}
	if groupIdx < 0 || groupIdx >= len(groups.Content) {
		return fmt.Errorf("%w: bookmark group index out of range", ErrNotFound)
	}
	items, _ := findMapValue(groups.Content[groupIdx], "items")
	if items == nil || items.Kind != yaml.SequenceNode || itemIdx < 0 || itemIdx >= len(items.Content) {
		return fmt.Errorf("%w: bookmark item index out of range", ErrNotFound)
	}
	item := items.Content[itemIdx]
	if item.Kind != yaml.MappingNode {
		return fmt.Errorf("%w: bookmark item is not a mapping", ErrInvalidInput)
	}

	setMapScalar(item, "name", name)
	setMapScalar(item, "url", cleanURL)
	setOrDeleteMapScalar(item, "icon", cleanIcon)
	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}

func (s *Store) AddBookmark(groupIdx int, name, rawURL, icon string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("%w: 名称不能为空", ErrInvalidInput)
	}
	cleanURL, err := validateHTTPURL(rawURL)
	if err != nil {
		return err
	}
	if cleanURL == "" {
		return fmt.Errorf("%w: URL 不能为空", ErrInvalidInput)
	}
	cleanIcon, err := validateIcon(icon)
	if err != nil {
		return err
	}

	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "bookmarks.yaml")
	doc, err := loadYAMLDoc(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		return err
	}
	groups, err := getGroupsSeq(doc)
	if err != nil {
		return err
	}
	if groupIdx < 0 || groupIdx >= len(groups.Content) {
		return fmt.Errorf("%w: bookmark group index out of range", ErrNotFound)
	}
	items, err := ensureItemsSeq(groups.Content[groupIdx])
	if err != nil {
		return err
	}

	item := &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
	setMapScalar(item, "name", name)
	setOrDeleteMapScalar(item, "icon", cleanIcon)
	setMapScalar(item, "url", cleanURL)
	items.Content = append(items.Content, item)

	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}

func (s *Store) DeleteBookmark(groupIdx, itemIdx int) error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "bookmarks.yaml")
	doc, err := loadYAMLDoc(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		return err
	}
	groups, err := getGroupsSeq(doc)
	if err != nil {
		return err
	}
	if groupIdx < 0 || groupIdx >= len(groups.Content) {
		return fmt.Errorf("%w: bookmark group index out of range", ErrNotFound)
	}
	items, _ := findMapValue(groups.Content[groupIdx], "items")
	if items == nil || items.Kind != yaml.SequenceNode || itemIdx < 0 || itemIdx >= len(items.Content) {
		return fmt.Errorf("%w: bookmark item index out of range", ErrNotFound)
	}
	items.Content = append(items.Content[:itemIdx], items.Content[itemIdx+1:]...)

	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}

func (s *Store) UpdateBookmarkGroup(groupIdx int, name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("%w: 分类名称不能为空", ErrInvalidInput)
	}

	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "bookmarks.yaml")
	doc, err := loadYAMLDoc(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		return err
	}
	groups, err := getGroupsSeq(doc)
	if err != nil {
		return err
	}
	if groupIdx < 0 || groupIdx >= len(groups.Content) {
		return fmt.Errorf("%w: bookmark group index out of range", ErrNotFound)
	}
	grp := groups.Content[groupIdx]
	if grp.Kind != yaml.MappingNode {
		return fmt.Errorf("%w: bookmark group is not a mapping", ErrInvalidInput)
	}

	setMapScalar(grp, "name", name)
	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}

func (s *Store) AddBookmarkGroup(name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("%w: 分类名称不能为空", ErrInvalidInput)
	}

	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "bookmarks.yaml")
	doc, groups, err := loadOrCreateGroupsDoc(path)
	if err != nil {
		return err
	}

	grp := &yaml.Node{
		Kind: yaml.MappingNode,
		Tag:  "!!map",
		Content: []*yaml.Node{
			{Kind: yaml.ScalarNode, Tag: "!!str", Value: "name"},
			{Kind: yaml.ScalarNode, Tag: "!!str", Style: yaml.DoubleQuotedStyle, Value: name},
			{Kind: yaml.ScalarNode, Tag: "!!str", Value: "items"},
			{Kind: yaml.SequenceNode, Tag: "!!seq"},
		},
	}
	groups.Content = append(groups.Content, grp)

	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}

func (s *Store) DeleteBookmarkGroup(groupIdx int) error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	path := filepath.Join(s.dir, "bookmarks.yaml")
	doc, err := loadYAMLDoc(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		return err
	}
	groups, err := getGroupsSeq(doc)
	if err != nil {
		return err
	}
	if groupIdx < 0 || groupIdx >= len(groups.Content) {
		return fmt.Errorf("%w: bookmark group index out of range", ErrNotFound)
	}
	groups.Content = append(groups.Content[:groupIdx], groups.Content[groupIdx+1:]...)

	if err := writeYAMLAtomic(path, doc); err != nil {
		return err
	}
	return s.Reload()
}
