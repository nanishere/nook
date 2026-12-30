package config

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDetectNetworkMode(t *testing.T) {
	store, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatalf("NewStore failed: %v", err)
	}
	defer store.Close()

	if !store.Snapshot().Config.Docker.Enabled {
		t.Errorf("default Docker.Enabled = false, want true")
	}

	cases := []struct {
		host string
		want string
	}{
		{"192.168.1.10:12345", "lan"},
		{"192.168.1.1", "lan"},
		{"10.0.0.5:8080", "lan"},
		{"172.17.0.1:8080", "lan"},
		{"172.200.1.1", "remote"},
		{"localhost:8080", "lan"},
		{"127.0.0.1:18080", "lan"},
		{"nas.local:8080", "lan"},
		{"home.nas:666", "remote"},
		{"dsm.nas:666", "remote"},
		{"nas.example.ts.net:12345", "remote"},
		{"dash.example.com", "remote"},
	}

	for _, tc := range cases {
		if got := store.DetectNetworkMode(tc.host); got != tc.want {
			t.Errorf("DetectNetworkMode(%q) = %q, want %q", tc.host, got, tc.want)
		}
	}
}

func TestConfigLoadsServicesAndBookmarks(t *testing.T) {
	dir := t.TempDir()
	var svc, bm strings.Builder
	svc.WriteString("groups:\n")
	bm.WriteString("groups:\n")
	for i := 1; i <= 5; i++ {
		fmt.Fprintf(&svc, "  - name: \"group-%d\"\n    items:\n      - name: \"svc-%d\"\n        url_lan: \"http://192.168.1.%d\"\n        url_remote: \"https://svc-%d.example.com\"\n", i, i, 10+i, i)
		fmt.Fprintf(&bm, "  - name: \"bm-%d\"\n    items:\n      - name: \"link-%d\"\n        url: \"https://example.com/%d\"\n", i, i, i)
	}
	if err := os.WriteFile(filepath.Join(dir, "services.yaml"), []byte(svc.String()), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "bookmarks.yaml"), []byte(bm.String()), 0o644); err != nil {
		t.Fatal(err)
	}
	store, err := NewStore(dir)
	if err != nil {
		t.Fatalf("NewStore failed: %v", err)
	}
	defer store.Close()

	snap := store.Snapshot()
	if len(snap.Services) != 5 {
		t.Fatalf("expected 5 service groups, got %d", len(snap.Services))
	}
	if len(snap.Bookmarks) != 5 {
		t.Fatalf("expected 5 bookmark groups, got %d", len(snap.Bookmarks))
	}
}

func TestReloadPreservesSnapshotAndNormalizesNilSlices(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "services.yaml"), []byte("groups:\n  - name: Empty\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	store, err := NewStore(dir)
	if err != nil {
		t.Fatalf("NewStore failed: %v", err)
	}
	defer store.Close()

	snap := store.Snapshot()
	if snap.Services == nil || len(snap.Services) != 1 || snap.Services[0].Items == nil {
		t.Fatalf("expected non-nil empty slices, got %+v", snap.Services)
	}
	if snap.Bookmarks == nil {
		t.Fatalf("expected non-nil empty bookmarks slice")
	}

	// Malformed YAML returns error and preserves previous snapshot.
	if err := os.WriteFile(filepath.Join(dir, "services.yaml"), []byte("groups: [broken"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := store.Reload(); err == nil {
		t.Fatal("expected Reload error on malformed YAML")
	}
	if len(store.Snapshot().Services) != 1 {
		t.Fatalf("previous snapshot should be preserved, got %+v", store.Snapshot().Services)
	}
}

func TestUpdateServicesAndBookmarksPreserveComments(t *testing.T) {
	dir := t.TempDir()
	svcYAML := `# header comment
groups:
  - name: "Tools"
    icon: "/icons/tools.svg"
    layout: "grid"
    items:
      # item comment
      - name: "OldApp"
        icon: "/icons/app.svg"
        description: "keep me"
        url_remote: "https://old.example.com"
        container: "oldapp"
`
	bmYAML := `# bookmarks header
groups:
  - name: "Daily"
    items:
      - name: "OldSite"
        icon: "/icons/site.svg"
        url: "https://old-site.example.com"
`
	svcPath := filepath.Join(dir, "services.yaml")
	bmPath := filepath.Join(dir, "bookmarks.yaml")
	if err := os.WriteFile(svcPath, []byte(svcYAML), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(bmPath, []byte(bmYAML), 0o644); err != nil {
		t.Fatal(err)
	}

	store, err := NewStore(dir)
	if err != nil {
		t.Fatalf("NewStore: %v", err)
	}
	defer store.Close()

	// Update service: rename, add missing url_lan, update url_remote, description, and icon (strip ?v=).
	if err := store.UpdateService(0, 0, "NewApp", "http://192.168.1.10:8080", "https://new.example.com", "updated desc", "/icons/new.svg?v=12345"); err != nil {
		t.Fatalf("UpdateService: %v", err)
	}
	svcRaw, err := os.ReadFile(svcPath)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"# header comment", "# item comment", "updated desc", "container: \"oldapp\"", "/icons/new.svg", "NewApp", "http://192.168.1.10:8080", "https://new.example.com"} {
		if !strings.Contains(string(svcRaw), want) {
			t.Fatalf("services.yaml missing %q:\n%s", want, string(svcRaw))
		}
	}
	if strings.Contains(string(svcRaw), "?v=12345") {
		t.Fatalf("expected ?v= cache buster to be stripped:\n%s", string(svcRaw))
	}

	// Clear optional url_lan, description, and icon.
	if err := store.UpdateService(0, 0, "NewApp", "", "https://new.example.com", "", ""); err != nil {
		t.Fatalf("UpdateService clear optional: %v", err)
	}
	svcRaw, _ = os.ReadFile(svcPath)
	for _, gone := range []string{"url_lan:", "description:", "icon: \"/icons/new.svg\""} {
		if strings.Contains(string(svcRaw), gone) {
			t.Fatalf("expected %q to be removed when cleared:\n%s", gone, string(svcRaw))
		}
	}
	if store.Snapshot().Services[0].Items[0].URLLAN != "" {
		t.Fatalf("snapshot url_lan should be empty")
	}

	// Add & delete service.
	if err := store.AddService(0, "Extra", "http://192.168.1.20:9000", "", "extra app", "https://example.com/icon.png"); err != nil {
		t.Fatalf("AddService: %v", err)
	}
	if len(store.Snapshot().Services[0].Items) != 2 {
		t.Fatalf("expected 2 services after add, got %d", len(store.Snapshot().Services[0].Items))
	}
	if err := store.DeleteService(0, 1); err != nil {
		t.Fatalf("DeleteService: %v", err)
	}
	if len(store.Snapshot().Services[0].Items) != 1 {
		t.Fatalf("expected 1 service after delete, got %d", len(store.Snapshot().Services[0].Items))
	}

	// Update, add, and delete service group.
	if err := store.UpdateServiceGroup(0, "Infra"); err != nil {
		t.Fatalf("UpdateServiceGroup: %v", err)
	}
	if store.Snapshot().Services[0].Name != "Infra" {
		t.Fatalf("got group name %q, want Infra", store.Snapshot().Services[0].Name)
	}
	if err := store.AddServiceGroup("Media"); err != nil {
		t.Fatalf("AddServiceGroup: %v", err)
	}
	if len(store.Snapshot().Services) != 2 || store.Snapshot().Services[1].Name != "Media" {
		t.Fatalf("unexpected services after AddServiceGroup: %+v", store.Snapshot().Services)
	}
	if err := store.DeleteServiceGroup(1); err != nil {
		t.Fatalf("DeleteServiceGroup: %v", err)
	}
	if len(store.Snapshot().Services) != 1 {
		t.Fatalf("expected 1 service group after delete, got %d", len(store.Snapshot().Services))
	}

	// Update, add, delete bookmark & bookmark group.
	if err := store.UpdateBookmark(0, 0, "NewSite", "https://new-site.example.com/path", "/icons/site.svg?v=99"); err != nil {
		t.Fatalf("UpdateBookmark: %v", err)
	}
	if err := store.UpdateBookmarkGroup(0, "Common"); err != nil {
		t.Fatalf("UpdateBookmarkGroup: %v", err)
	}
	bmRaw, _ := os.ReadFile(bmPath)
	for _, want := range []string{"# bookmarks header", "/icons/site.svg", "Common", "NewSite", "https://new-site.example.com/path"} {
		if !strings.Contains(string(bmRaw), want) {
			t.Fatalf("bookmarks.yaml missing %q:\n%s", want, string(bmRaw))
		}
	}
	if strings.Contains(string(bmRaw), "?v=99") {
		t.Fatalf("expected bookmark icon ?v= to be stripped:\n%s", string(bmRaw))
	}
	if err := store.AddBookmark(0, "AddedBm", "https://added.example.com", ""); err != nil {
		t.Fatalf("AddBookmark: %v", err)
	}
	if len(store.Snapshot().Bookmarks[0].Items) != 2 {
		t.Fatalf("expected 2 bookmarks after add")
	}
	if err := store.DeleteBookmark(0, 1); err != nil {
		t.Fatalf("DeleteBookmark: %v", err)
	}
	if err := store.AddBookmarkGroup("Dev"); err != nil {
		t.Fatalf("AddBookmarkGroup: %v", err)
	}
	if len(store.Snapshot().Bookmarks) != 2 {
		t.Fatalf("expected 2 bookmark groups after add")
	}
	if err := store.DeleteBookmarkGroup(1); err != nil {
		t.Fatalf("DeleteBookmarkGroup: %v", err)
	}

	// Validation errors.
	if err := store.UpdateService(0, 0, " ", "http://192.168.1.1", "", "", ""); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("empty service name err = %v, want ErrInvalidInput", err)
	}
	if err := store.UpdateService(0, 0, "App", "", "", "", ""); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("both urls empty err = %v, want ErrInvalidInput", err)
	}
	if err := store.UpdateService(0, 0, "App", "javascript:alert(1)", "", "", ""); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("javascript url err = %v, want ErrInvalidInput", err)
	}
	if err := store.UpdateService(0, 0, "App", "http://192.168.1.1", "", "", "/icons/../secret.png"); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("icon traversal err = %v, want ErrInvalidInput", err)
	}
	if err := store.UpdateBookmark(0, 0, "Site", "data:text/html,hi", ""); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("data url err = %v, want ErrInvalidInput", err)
	}
	if err := store.UpdateBookmark(0, 0, "Site", "https://example.com", "javascript:alert(1)"); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("bad bookmark icon err = %v, want ErrInvalidInput", err)
	}
	if err := store.UpdateBookmark(0, 0, "Site", "", ""); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("empty bookmark url err = %v, want ErrInvalidInput", err)
	}
	if err := store.UpdateServiceGroup(0, ""); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("empty service group name err = %v, want ErrInvalidInput", err)
	}
	if err := store.UpdateBookmarkGroup(0, ""); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("empty bookmark group name err = %v, want ErrInvalidInput", err)
	}

	// Out-of-range errors.
	if err := store.UpdateService(5, 0, "App", "http://192.168.1.1", "", "", ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("out-of-range service group err = %v, want ErrNotFound", err)
	}
	if err := store.UpdateService(0, 5, "App", "http://192.168.1.1", "", "", ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("out-of-range service item err = %v, want ErrNotFound", err)
	}
	if err := store.DeleteService(0, 9); !errors.Is(err, ErrNotFound) {
		t.Fatalf("delete out-of-range service err = %v, want ErrNotFound", err)
	}
	if err := store.UpdateServiceGroup(-1, "X"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("negative group index err = %v, want ErrNotFound", err)
	}
	if err := store.DeleteServiceGroup(9); !errors.Is(err, ErrNotFound) {
		t.Fatalf("delete out-of-range service group err = %v, want ErrNotFound", err)
	}
	if err := store.UpdateBookmark(0, 9, "X", "https://example.com", ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("out-of-range bookmark item err = %v, want ErrNotFound", err)
	}
	if err := store.DeleteBookmark(0, 9); !errors.Is(err, ErrNotFound) {
		t.Fatalf("delete out-of-range bookmark err = %v, want ErrNotFound", err)
	}
	if err := store.UpdateBookmarkGroup(3, "X"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("out-of-range bookmark group err = %v, want ErrNotFound", err)
	}
	if err := store.DeleteBookmarkGroup(3); !errors.Is(err, ErrNotFound) {
		t.Fatalf("delete out-of-range bookmark group err = %v, want ErrNotFound", err)
	}

	// Creating groups when YAML files do not yet exist.
	emptyDir := t.TempDir()
	emptyStore, err := NewStore(emptyDir)
	if err != nil {
		t.Fatalf("NewStore empty: %v", err)
	}
	defer emptyStore.Close()
	if err := emptyStore.AddServiceGroup("First"); err != nil {
		t.Fatalf("AddServiceGroup on empty dir: %v", err)
	}
	if err := emptyStore.AddService(0, "Svc1", "http://127.0.0.1:8080", "", "", ""); err != nil {
		t.Fatalf("AddService on newly created group: %v", err)
	}
	if err := emptyStore.AddBookmarkGroup("FirstBm"); err != nil {
		t.Fatalf("AddBookmarkGroup on empty dir: %v", err)
	}
	if err := emptyStore.AddBookmark(0, "Bm1", "https://example.com", ""); err != nil {
		t.Fatalf("AddBookmark on newly created group: %v", err)
	}
}
