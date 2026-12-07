try { const t = localStorage.getItem("prjcost.theme"); document.documentElement.dataset.theme = ["light", "dark"].includes(t) ? t : "light"; } catch (e) {}
try { if (localStorage.getItem("prjcost.wide") === "1") document.documentElement.dataset.wide = "1"; } catch (e) {}
