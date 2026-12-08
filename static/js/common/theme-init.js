try { const t = localStorage.getItem("prjcost.theme"); document.documentElement.dataset.theme = ["light", "dark"].includes(t) ? t : "light"; } catch (e) {}
