"use strict";

const api = window.hostApi;

const elements = {
  lanUrl: document.getElementById("lanUrl"),
  localUrl: document.getElementById("localUrl"),
  qr: document.getElementById("qr"),
  urls: document.getElementById("urls"),
  more: document.getElementById("more"),
  warning: document.getElementById("warning"),
  copy: document.getElementById("copy"),
  open: document.getElementById("open"),
  backup: document.getElementById("backup"),
  data: document.getElementById("data"),
  autostart: document.getElementById("autostart"),
  quit: document.getElementById("quit"),
  version: document.getElementById("version"),
  portText: document.getElementById("portText"),
};

let currentInfo = null;

function render(info) {
  currentInfo = info;

  elements.lanUrl.textContent = info.lanUrl || "لا يوجد عنوان شبكة";
  elements.localUrl.textContent = info.localUrl;
  elements.version.textContent = `v${info.version}`;
  elements.portText.textContent = String(info.port);
  elements.autostart.checked = Boolean(info.autostart);
  elements.warning.classList.toggle("hidden", Boolean(info.lanUrl));
  elements.copy.disabled = !info.lanUrl;

  if (info.qrDataUrl) {
    elements.qr.src = info.qrDataUrl;
    elements.qr.style.display = "";
  } else {
    elements.qr.removeAttribute("src");
    elements.qr.style.display = "none";
  }

  const allUrls = info.lanUrls || [];
  elements.urls.replaceChildren(
    ...allUrls.map((url) => {
      const item = document.createElement("li");
      item.textContent = url;
      return item;
    }),
  );
  elements.more.classList.toggle("hidden", allUrls.length <= 1);
}

elements.copy.addEventListener("click", () => {
  void api.copyLanUrl().then((copied) => {
    if (!copied) return;
    const previous = elements.copy.textContent;
    elements.copy.textContent = "تم النسخ ✓";
    setTimeout(() => {
      elements.copy.textContent = previous;
    }, 1500);
  });
});

elements.open.addEventListener("click", () => {
  void api.openBrowser();
});

elements.backup.addEventListener("click", () => {
  elements.backup.disabled = true;
  elements.backup.textContent = "جارٍ الإنشاء…";
  void api
    .createBackup()
    .catch((error) => {
      window.alert(`تعذر إنشاء النسخة الاحتياطية:\n${error}`);
    })
    .finally(() => {
      elements.backup.disabled = false;
      elements.backup.textContent = "إنشاء نسخة احتياطية";
    });
});

elements.data.addEventListener("click", () => {
  void api.openDataFolder();
});

elements.autostart.addEventListener("change", () => {
  void api.setAutostart(elements.autostart.checked).then((enabled) => {
    elements.autostart.checked = Boolean(enabled);
  });
});

elements.quit.addEventListener("click", () => {
  const confirmed = window.confirm(
    "سيتم إيقاف الخادم ولن تتمكن الأجهزة الأخرى من الوصول إلى التطبيق. هل تريد المتابعة؟",
  );
  if (confirmed) void api.quit();
});

api.onInfoChanged(render);
void api.getInfo().then(render);
