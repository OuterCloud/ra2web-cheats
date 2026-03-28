/**
 * RA2WEB 作弊面板 - 纯键盘操作
 *
 * F9        = 显示/隐藏面板
 * 面板打开时按数字键 0-8 触发功能
 * ESC       = 关闭面板
 */

(function () {
  "use strict";

  // ========== Phase 1: 捕获 Application ==========
  let capturedApp = null;

  const fakeAutomation = {
    registerApplication(app) {
      capturedApp = app;
      console.log("[Cheats] ✅ Application captured");
      return { appReady: false, menuReady: false, gameReady: false };
    },
    registerGuiContext() {
      return { appReady: false, menuReady: false, gameReady: false };
    },
  };

  if (!window.__RA2WEB_AUTOMATION__) {
    window.__RA2WEB_AUTOMATION__ = fakeAutomation;
  } else {
    const orig = window.__RA2WEB_AUTOMATION__;
    const origReg = orig.registerApplication?.bind(orig);
    orig.registerApplication = function (app) {
      capturedApp = app;
      console.log("[Cheats] ✅ Application captured (wrapped)");
      return origReg ? origReg(app) : fakeAutomation.registerApplication(app);
    };
  }

  // ========== 深度搜索游戏对象 ==========

  // 缓存找到的引用，避免每次都搜索
  let cachedGame = null;
  let cachedPlayer = null;
  let cacheTime = 0;

  function isGameObject(obj) {
    return (
      obj &&
      typeof obj === "object" &&
      obj.mapShroudTrait &&
      typeof obj.getCombatants === "function" &&
      typeof obj.addPlayer === "function"
    );
  }

  function isPlayerObject(obj) {
    return (
      obj &&
      typeof obj === "object" &&
      typeof obj._credits === "number" &&
      typeof obj.getOwnedObjects === "function" &&
      obj.name &&
      !obj.isAi
    );
  }

  // 在对象树中搜索 game 和 player，限制深度防止卡死
  function deepSearch(root, maxDepth, visited) {
    if (!root || maxDepth <= 0) return { game: null, player: null };
    if (typeof root !== "object") return { game: null, player: null };
    if (visited.has(root)) return { game: null, player: null };
    visited.add(root);

    let game = null,
      player = null;

    try {
      const keys = Object.keys(root);
      for (const key of keys) {
        if (game && player) break;
        try {
          const val = root[key];
          if (!val || typeof val !== "object") continue;
          if (!game && isGameObject(val)) {
            game = val;
            continue;
          }
          if (!player && isPlayerObject(val)) {
            player = val;
            continue;
          }
          // 递归搜索
          if (maxDepth > 1) {
            const sub = deepSearch(val, maxDepth - 1, visited);
            if (sub.game) game = sub.game;
            if (sub.player) player = sub.player;
          }
        } catch (e) {}
      }
    } catch (e) {}

    return { game, player };
  }

  function findGameAndPlayer() {
    // 使用缓存（2秒内有效）
    const now = Date.now();
    if (cachedGame && cachedPlayer && now - cacheTime < 2000) {
      // 验证缓存仍然有效
      try {
        if (cachedGame.mapShroudTrait && !cachedPlayer.defeated) {
          return { game: cachedGame, player: cachedPlayer };
        }
      } catch (e) {}
      cachedGame = cachedPlayer = null;
    }

    let game = null,
      player = null;

    // 策略1: app -> rootController -> screen -> playerUi
    try {
      const app = capturedApp;
      if (app) {
        // rootController 可能被 minify 了，遍历 app 的属性找 screenStack
        for (const key of Object.keys(app)) {
          const val = app[key];
          if (!val || typeof val !== "object") continue;
          // 找有 getCurrentScreen 或 screenStack 的对象
          if (typeof val.getCurrentScreen === "function") {
            const screen = val.getCurrentScreen();
            if (screen) {
              // 在 screen 上找 playerUi（有 game 和 player 属性的对象）
              for (const sk of Object.keys(screen)) {
                const sv = screen[sk];
                if (!sv || typeof sv !== "object") continue;
                if (sv.game && isGameObject(sv.game)) {
                  game = sv.game;
                  if (sv.player && typeof sv.player._credits === "number") {
                    player = sv.player;
                  }
                  break;
                }
              }
              // 也直接在 screen 上找
              if (!game) {
                for (const sk of Object.keys(screen)) {
                  const sv = screen[sk];
                  if (isGameObject(sv)) {
                    game = sv;
                    break;
                  }
                }
              }
            }
            if (game) break;
          }
        }
      }
    } catch (e) {
      console.warn("[Cheats] 策略1失败:", e);
    }

    // 策略2: 从 app 深度搜索（深度3）
    if (!game && capturedApp) {
      try {
        const result = deepSearch(capturedApp, 3, new Set());
        if (result.game) game = result.game;
        if (result.player) player = result.player;
      } catch (e) {}
    }

    // 策略3: 从 game 找 player
    if (game && !player) {
      try {
        for (const p of game.getCombatants?.() || []) {
          if (p && !p.isAi && !p.defeated && !p.isObserver) {
            player = p;
            break;
          }
        }
      } catch (e) {}
    }

    // 更新缓存
    if (game && player) {
      cachedGame = game;
      cachedPlayer = player;
      cacheTime = now;
    }

    return { game, player };
  }

  // ========== 作弊功能 ==========

  let invincibilityActive = false;
  let invincibilityInterval = null;
  let autoMoneyInterval = null;

  function enableCheats() {
    let ok = false;
    try {
      if (window.r && "cheats" in window.r) {
        window.r.cheats = true;
        ok = true;
      }
    } catch (e) {}
    showToast(ok ? "✅ 作弊模式已开启" : "⚠️ 请先进入游戏对局");
  }

  function addMoney(amount) {
    const { player } = findGameAndPlayer();
    if (player) {
      player.credits = (player.credits || 0) + amount;
      showToast(`💰 +${amount} (当前: ${player.credits})`);
    } else {
      showToast("❌ 未找到玩家");
    }
  }

  function revealMap() {
    const { game, player } = findGameAndPlayer();
    if (game?.mapShroudTrait && player) {
      game.mapShroudTrait.revealMap(player, game);
      showToast("🗺️ 地图已全部开放");
    } else {
      showToast("❌ 未找到游戏实例");
    }
  }

  function toggleSpeedBuild() {
    try {
      const app = capturedApp;
      if (app) {
        for (const key of Object.keys(app)) {
          const val = app[key];
          if (
            val &&
            typeof val === "object" &&
            typeof val.getCurrentScreen === "function"
          ) {
            const screen = val.getCurrentScreen();
            if (screen) {
              for (const sk of Object.keys(screen)) {
                const sv = screen[sk];
                if (
                  sv &&
                  typeof sv === "object" &&
                  "value" in sv &&
                  typeof sv.value === "boolean" &&
                  sk.toLowerCase().includes("speed") === false
                ) {
                  // 找 speedCheat: BoxedVar with boolean value
                  // 不太可靠，用另一种方式
                }
              }
              // 找所有 BoxedVar(boolean) 类型的属性
              if (screen.speedCheat) {
                screen.speedCheat.value = !screen.speedCheat.value;
                showToast(
                  screen.speedCheat.value
                    ? "⚡ 快速建造: 开"
                    : "⚡ 快速建造: 关",
                );
                return;
              }
            }
          }
        }
      }
    } catch (e) {}
    // 回退: 模拟 Ctrl+Q
    const target = document.querySelector("canvas") || document.body;
    const kc = 81;
    const opts = {
      key: "q",
      code: "KeyQ",
      keyCode: kc,
      which: kc,
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
    };
    target.dispatchEvent(new KeyboardEvent("keydown", opts));
    setTimeout(
      () => target.dispatchEvent(new KeyboardEvent("keyup", opts)),
      50,
    );
    showToast("⚡ 快速建造已切换");
  }

  function toggleInvincibility() {
    invincibilityActive = !invincibilityActive;
    if (invincibilityActive) {
      invincibilityInterval = setInterval(() => {
        const { player } = findGameAndPlayer();
        if (!player) return;
        try {
          for (const u of player.getOwnedObjects?.() || [])
            if (
              u?.healthTrait &&
              u.healthTrait.hitPoints < u.healthTrait.maxHitPoints
            )
              u.healthTrait.setHitPoints(u.healthTrait.maxHitPoints);
        } catch (e) {}
      }, 500);
    } else {
      clearInterval(invincibilityInterval);
      invincibilityInterval = null;
    }
    showToast(invincibilityActive ? "🛡️ 无敌: 已开启" : "🛡️ 无敌: 已关闭");
    refreshPanel();
  }

  function healAllUnits() {
    const { player } = findGameAndPlayer();
    if (!player) {
      showToast("❌ 未找到玩家");
      return;
    }
    let count = 0;
    for (const u of player.getOwnedObjects?.() || [])
      if (
        u?.healthTrait &&
        u.healthTrait.hitPoints < u.healthTrait.maxHitPoints
      ) {
        u.healthTrait.setHitPoints(u.healthTrait.maxHitPoints);
        count++;
      }
    showToast(`❤️ 已治疗 ${count} 个单位`);
  }

  function toggleAutoMoney() {
    if (autoMoneyInterval) {
      clearInterval(autoMoneyInterval);
      autoMoneyInterval = null;
    } else {
      autoMoneyInterval = setInterval(() => {
        const { player } = findGameAndPlayer();
        if (player) player.credits = (player.credits || 0) + 10000;
      }, 5000);
    }
    showToast(autoMoneyInterval ? "💰 自动加钱: 开启" : "💰 自动加钱: 关闭");
    refreshPanel();
  }

  function debugInfo() {
    const app = capturedApp;
    const lines = [`app: ${app ? "✅" : "❌"}`];
    if (app) {
      const keys = Object.keys(app);
      lines.push(`app keys(${keys.length}): ${keys.slice(0, 15).join(", ")}`);
      for (const k of keys) {
        try {
          const v = app[k];
          if (
            v &&
            typeof v === "object" &&
            typeof v.getCurrentScreen === "function"
          ) {
            lines.push(`controller: app.${k} ✅`);
            const scr = v.getCurrentScreen();
            if (scr) {
              const skeys = Object.keys(scr);
              lines.push(
                `screen keys(${skeys.length}): ${skeys
                  .slice(0, 15)
                  .join(", ")}`,
              );
              for (const sk of skeys) {
                try {
                  const sv = scr[sk];
                  if (sv && typeof sv === "object" && sv.game)
                    lines.push(`  ${sk}.game ✅`);
                  if (sv && typeof sv === "object" && sv.player)
                    lines.push(`  ${sk}.player ✅`);
                  if (isGameObject(sv)) lines.push(`  ${sk} IS game ✅`);
                } catch (e) {}
              }
            } else {
              lines.push("screen: null ❌");
            }
          }
        } catch (e) {}
      }
    }
    const { game, player } = findGameAndPlayer();
    lines.push(
      `game: ${game ? "✅" : "❌"}, player: ${
        player ? "✅ " + player.name : "❌"
      }`,
    );
    console.log("[Cheats Debug]\n" + lines.join("\n"));
    showToast("🔍 调试信息已输出到控制台 (F12)");
  }

  // ========== 菜单 ==========

  const menuItems = [
    { key: "0", label: "输出调试信息", icon: "🔍", action: debugInfo },
    { key: "1", label: "开启作弊模式", icon: "✅", action: enableCheats },
    {
      key: "2",
      label: "金钱 +10000",
      icon: "💰",
      action: () => addMoney(10000),
    },
    {
      key: "3",
      label: "金钱 +50000",
      icon: "💰",
      action: () => addMoney(50000),
    },
    {
      key: "4",
      label: () => (autoMoneyInterval ? "自动加钱 [开]" : "自动加钱"),
      icon: "💰",
      action: toggleAutoMoney,
    },
    { key: "5", label: "开放全部地图", icon: "🗺️", action: revealMap },
    {
      key: "6",
      label: () => (invincibilityActive ? "无敌模式 [开]" : "无敌模式"),
      icon: "🛡️",
      action: toggleInvincibility,
    },
    { key: "7", label: "全部单位满血", icon: "❤️", action: healAllUnits },
    { key: "8", label: "快速建造切换", icon: "⚡", action: toggleSpeedBuild },
  ];

  // ========== UI ==========
  let panelVisible = false;

  function showToast(msg) {
    let t = document.getElementById("cheat-toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "cheat-toast";
      Object.assign(t.style, {
        position: "fixed",
        top: "10px",
        left: "50%",
        transform: "translateX(-50%)",
        background: "rgba(0,0,0,0.88)",
        color: "#0f0",
        padding: "8px 22px",
        borderRadius: "6px",
        fontSize: "14px",
        fontFamily: "monospace",
        zIndex: "100001",
        transition: "opacity 0.3s",
        pointerEvents: "none",
        border: "1px solid #0f04",
        whiteSpace: "nowrap",
      });
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.opacity = "1";
    clearTimeout(t._timer);
    t._timer = setTimeout(() => {
      t.style.opacity = "0";
    }, 2500);
  }

  function getLabel(item) {
    return typeof item.label === "function" ? item.label() : item.label;
  }

  function refreshPanel() {
    const panel = document.getElementById("cheat-panel");
    if (!panel) return;
    panel.querySelectorAll(".cheat-row").forEach((row, i) => {
      const span = row.querySelector(".cheat-label");
      if (span && menuItems[i])
        span.textContent = `[${menuItems[i].key}] ${
          menuItems[i].icon
        } ${getLabel(menuItems[i])}`;
    });
  }

  function createPanel() {
    if (document.getElementById("cheat-panel")) return;
    const p = document.createElement("div");
    p.id = "cheat-panel";
    Object.assign(p.style, {
      position: "fixed",
      top: "50%",
      left: "50%",
      transform: "translate(-50%,-50%)",
      background: "rgba(5,5,5,0.94)",
      border: "1px solid #0f04",
      borderRadius: "10px",
      padding: "16px 20px",
      zIndex: "100000",
      fontFamily: "monospace",
      fontSize: "14px",
      color: "#0f0",
      display: "none",
      minWidth: "280px",
      boxShadow: "0 0 40px rgba(0,255,0,0.12)",
    });
    const title = document.createElement("div");
    title.textContent = "🎮 RA2 作弊面板";
    Object.assign(title.style, {
      fontSize: "16px",
      fontWeight: "bold",
      marginBottom: "10px",
      textAlign: "center",
      borderBottom: "1px solid #0f03",
      paddingBottom: "8px",
    });
    p.appendChild(title);
    menuItems.forEach((item) => {
      const row = document.createElement("div");
      row.className = "cheat-row";
      Object.assign(row.style, { padding: "5px 4px" });
      const span = document.createElement("span");
      span.className = "cheat-label";
      span.textContent = `[${item.key}] ${item.icon} ${getLabel(item)}`;
      row.appendChild(span);
      p.appendChild(row);
    });
    const footer = document.createElement("div");
    Object.assign(footer.style, {
      marginTop: "10px",
      fontSize: "11px",
      color: "#0a0",
      borderTop: "1px solid #0f03",
      paddingTop: "8px",
      textAlign: "center",
    });
    footer.textContent = "按数字键触发 | ESC/F9 关闭";
    p.appendChild(footer);
    document.body.appendChild(p);
  }

  function togglePanel() {
    createPanel();
    const p = document.getElementById("cheat-panel");
    panelVisible = !panelVisible;
    p.style.display = panelVisible ? "block" : "none";
    if (panelVisible) refreshPanel();
  }

  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "F9") {
        e.preventDefault();
        e.stopPropagation();
        togglePanel();
        return;
      }
      if (panelVisible) {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          togglePanel();
          return;
        }
        const item = menuItems.find((m) => m.key === e.key);
        if (item) {
          e.preventDefault();
          e.stopPropagation();
          item.action();
          refreshPanel();
        }
      }
    },
    true,
  );

  console.log(
    "%c[RA2 Cheats] 已加载! F9 打开面板",
    "color:#0f0;font-size:14px;font-weight:bold",
  );
})();
