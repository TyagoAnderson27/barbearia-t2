// Painel do dono: confirma e cancela horários. Cada horário confirmado é gravado em:
//  - "agendamentos": dados completos do cliente (só o dono consegue ler)
//  - "ocupados": só data, barbeiro e faixa de horas (a página pública lê para esconder o horário)
(function () {
  const $ = (s) => document.querySelector(s);
  const pad = (n) => String(n).padStart(2, "0");
  const toISO = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const parseISO = (s) => { const p = s.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const horaFmt = (m) => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
  const dataLonga = (iso) => { const d = parseISO(iso); return DIAS[d.getDay()] + " (" + pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + ")"; };
  // Converte o telefone digitado em número com DDI 55; devolve "" se não parecer um celular/fixo válido
  const telZap = (t) => {
    let d = String(t || "").replace(/\D/g, "").replace(/^0+/, "");
    if (d.length === 10 || d.length === 11) d = "55" + d;
    return /^55\d{10,11}$/.test(d) ? d : "";
  };
  const telBonito = (t) => {
    let d = String(t || "").replace(/\D/g, "");
    if ((d.length === 12 || d.length === 13) && d.indexOf("55") === 0) d = d.slice(2);
    if (d.length === 11) return "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7);
    if (d.length === 10) return "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6);
    return String(t || "");
  };
  const linkAviso = (r) => {
    const n = telZap(r.telefone);
    if (!n) return "";
    const msg = "Olá, " + r.nome + "! Seu horário na " + CONFIG.nome + " está confirmado: " +
      dataLonga(r.data) + " às " + horaFmt(r.inicio) + ", " + r.servicoNome + " com " + r.barbeiroNome + ". Te esperamos!";
    return "https://wa.me/" + n + "?text=" + encodeURIComponent(msg);
  };
  // Link de avaliação no Google: o direto (dados.js > mapa.avaliar), senão a página da barbearia no Maps
  const linkGoogle = () => {
    const mp = CONFIG.mapa || {};
    return mp.avaliar || mp.link || "https://www.google.com/search?q=" + encodeURIComponent(CONFIG.nome + " " + CONFIG.endereco + " avaliações");
  };
  const linkAvaliacao = (r) => {
    const n = telZap(r.telefone);
    if (!n) return "";
    const msg = "Olá, " + r.nome.split(" ")[0] + "! Obrigado por escolher a " + CONFIG.nome + " 💈\n\n" +
      "Se puder, deixe sua avaliação no Google. Leva menos de 1 minuto e ajuda muito a gente:\n" + linkGoogle();
    return "https://wa.me/" + n + "?text=" + encodeURIComponent(msg);
  };
  // ---- Preço do atendimento ----
  // Mesmo cálculo do site: serviço único pelo id; combo soma os serviços pelo nome ("Degradê + Barba") e aplica o desconto.
  // Devolve null quando algum serviço é "Sob consulta" ou não é reconhecido.
  const PCT = typeof CONFIG.descontoCombo === "number" ? CONFIG.descontoCombo : 5;
  const precoDe = (id, nome) => {
    const um = SERVICOS.find((s) => s.id === id);
    if (um) return um.preco == null ? null : um.preco;
    const partes = String(nome || "").split(" + ").map((n) => SERVICOS.find((s) => s.nome === n.trim()));
    if (!partes.length || partes.some((s) => !s || s.preco == null)) return null;
    const sub = partes.reduce((a, s) => a + s.preco, 0);
    return sub - (partes.length > 1 ? Math.round(sub * PCT) / 100 : 0);
  };
  // Horários antigos não têm preço salvo: usa a tabela atual
  // Valor final informado ao finalizar vale mais que o previsto
  const valorDe = (r) => (r.status === "atendido" && (typeof r.precoFinal === "number" || r.precoFinal === null) ? r.precoFinal
    : typeof r.preco === "number" ? r.preco : r.preco === null ? null : precoDe(r.servicoId, r.servicoNome));
  const moeda = (v) => (v == null ? "a combinar" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
  // O atendimento já começou? (dia passado, ou hoje a partir do horário de início)
  const comecou = (r) => {
    const agora = new Date(), hoje = toISO(agora);
    return r.data < hoje || (r.data === hoje && agora.getHours() * 60 + agora.getMinutes() >= r.inicio);
  };
  // O serviço já terminou? (dia passado, ou hoje depois do horário de fim)
  const terminou = (r) => {
    const agora = new Date(), hoje = toISO(agora);
    return r.data < hoje || (r.data === hoje && agora.getHours() * 60 + agora.getMinutes() >= r.fim);
  };

  $("#marca").textContent = CONFIG.nome;
  document.title = "Agenda " + CONFIG.nome;

  if (typeof firebase === "undefined" || typeof firebaseConfig === "undefined" || !firebaseConfig.projectId) {
    $("#telaLogin").hidden = true;
    $("#avisoConfig").hidden = false;
    return;
  }
  firebase.initializeApp(firebaseConfig);
  const auth = firebase.auth();
  // Mantém o login salvo neste aparelho: o dono só digita e-mail e senha uma vez, até tocar em "Sair".
  auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch((e) => console.warn("Persistência:", e));
  // PWA: registra o service worker também por aqui (caminho relativo, funciona no GitHub Pages)
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("Service worker:", e)));
  }
  const db = firebase.firestore();

  let reservas = [];
  let pedidos = [];
  let pedidoAtual = null;
  let pararPedidos = null;
  let iniciado = false;
  const servicos = SERVICOS;
  // Pedido de combo (vários serviços): vira uma opção temporária com o tempo total do pedido (fim - início)
  let extra = null;
  const todos = () => (extra ? servicos.concat([extra]) : servicos);
  const achaServ = (id) => todos().find((x) => x.id === id);
  function montarServicos() {
    $("#servicoSel").innerHTML = todos().map((s) => '<option value="' + esc(s.id) + '">' + esc(s.nome) + " (" + s.min + " min)</option>").join("");
  }
  const barbeiros = BARBEIROS.filter((b) => b.id !== "qualquer");

  // ---- Login ----
  const msgLogin = (code) => ({
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/wrong-password": "E-mail ou senha incorretos.",
    "auth/user-not-found": "E-mail ou senha incorretos.",
    "auth/invalid-email": "Digite um e-mail válido.",
    "auth/too-many-requests": "Muitas tentativas. Espere alguns minutos e tente de novo.",
    "auth/network-request-failed": "Sem conexão com a internet."
  }[code] || "Não foi possível entrar. Tente de novo.");

  $("#formLogin").addEventListener("submit", (e) => {
    e.preventDefault();
    $("#erroLogin").textContent = "";
    auth.signInWithEmailAndPassword($("#email").value.trim(), $("#senha").value)
      .catch((err) => { $("#erroLogin").textContent = msgLogin(err.code); });
  });
  $("#sair").addEventListener("click", () => auth.signOut());

  auth.onAuthStateChanged((user) => {
    $("#telaLogin").hidden = !!user;
    $("#telaAgenda").hidden = !user;
    $("#sair").hidden = !user;
    if (user && !iniciado) { iniciado = true; iniciar(); }
    if (!user) {
      iniciado = false; $("#senha").value = "";
      if (pararPedidos) { pararPedidos(); pararPedidos = null; }
      pedidos = []; pedidoAtual = null;
    }
  });

  // ---- Agenda ----
  function iniciar() {
    montarServicos();
    $("#barbeiroSel").innerHTML = barbeiros.map((b) => '<option value="' + b.id + '">' + esc(b.nome) + "</option>").join("");
    $("#folgaBarbeiro").innerHTML = barbeiros.map((b) => '<option value="' + esc(b.id) + '">' + esc(b.nome) + "</option>").join("");
    $("#folgaData").value = toISO(new Date());
    if ($("#folgaDas")) montarHorasFolga();
    carregarFolgas();
    iniciarHist();
    $("#dia").value = toISO(new Date());
    carregarDia();
    escutarPedidos();
  }

  // ---- Pedidos feitos pelo site (atualizam sozinhos) ----
  // ---- Alerta de pedido novo (app aberto): som, vibração, aviso na tela, número no título e no ícone ----
  let vistos = new Set();
  let primeiraLeitura = true;
  let audioCtx = null;
  function destravarAudio() {   // o navegador só libera o som depois de um toque na tela
    try {
      if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); }
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    } catch (e) {}
  }
  ["click", "touchstart", "keydown"].forEach((ev) => document.addEventListener(ev, destravarAudio, { passive: true }));
  function tocarSom() {
    if (!audioCtx || audioCtx.state !== "running") return;
    const t0 = audioCtx.currentTime;
    [[880, 0], [1175, 0.2], [880, 0.4], [1175, 0.6]].forEach((n) => {
      const osc = audioCtx.createOscillator(), ganho = audioCtx.createGain();
      osc.type = "sine"; osc.frequency.value = n[0];
      ganho.gain.setValueAtTime(0.0001, t0 + n[1]);
      ganho.gain.exponentialRampToValueAtTime(0.4, t0 + n[1] + 0.02);
      ganho.gain.exponentialRampToValueAtTime(0.0001, t0 + n[1] + 0.18);
      osc.connect(ganho); ganho.connect(audioCtx.destination);
      osc.start(t0 + n[1]); osc.stop(t0 + n[1] + 0.2);
    });
  }
  let timerAviso = null;
  function mostrarAviso(novos) {
    let el = $("#avisoPedido");
    if (!el) {
      el = document.createElement("button");
      el.type = "button"; el.id = "avisoPedido"; el.className = "aviso-pedido";
      el.setAttribute("role", "status");
      el.addEventListener("click", () => { el.hidden = true; $("#blocoPedidos").scrollIntoView({ behavior: "smooth", block: "start" }); });
      document.body.appendChild(el);
    }
    el.textContent = novos.length === 1 ? "Novo pedido de " + novos[0].nome + ". Toque para ver." : novos.length + " novos pedidos. Toque para ver.";
    el.hidden = false;
    clearTimeout(timerAviso);
    timerAviso = setTimeout(() => { el.hidden = true; }, 10000);
  }
  function alertarNovos(novos) {
    tocarSom();
    try { if (navigator.vibrate) navigator.vibrate([250, 120, 250, 120, 500]); } catch (e) {}
    mostrarAviso(novos);
  }
  function atualizarIndicadores() {
    const n = pedidos.length;
    document.title = (n ? "(" + n + ") " : "") + "Agenda " + CONFIG.nome;
    try {
      if (n && navigator.setAppBadge) navigator.setAppBadge(n);
      else if (!n && navigator.clearAppBadge) navigator.clearAppBadge();
    } catch (e) {}
  }

  function escutarPedidos() {
    if (pararPedidos) pararPedidos();
    primeiraLeitura = true; vistos = new Set();
    pararPedidos = db.collection("pedidos").where("status", "==", "pendente").onSnapshot((snap) => {
      const hoje = toISO(new Date());
      pedidos = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()))
        .filter((p) => p.data >= hoje)
        .sort((a, b) => (a.data === b.data ? a.inicio - b.inicio : a.data < b.data ? -1 : 1));
      const novos = pedidos.filter((p) => !vistos.has(p.id));
      vistos = new Set(pedidos.map((p) => p.id));
      desenharPedidos();
      if (!primeiraLeitura && novos.length) alertarNovos(novos);
      primeiraLeitura = false;
    }, (err) => {
      console.warn(err);
      $("#vazioPedidos").hidden = false;
      $("#vazioPedidos").textContent = "Não foi possível ler os pedidos. Confira se as regras do Firestore têm a coleção \"pedidos\".";
    });
  }

  function desenharPedidos() {
    atualizarIndicadores();
    $("#contaPedidos").textContent = pedidos.length ? "(" + pedidos.length + ")" : "";
    $("#vazioPedidos").textContent = "Nenhum pedido novo.";
    $("#vazioPedidos").hidden = pedidos.length > 0;
    $("#listaPedidos").innerHTML = pedidos.map((p) => {
      const barb = p.barbeiroId === "qualquer" ? "qualquer barbeiro" : p.barbeiroNome;
      return '<li><div class="hora">' + horaFmt(p.inicio) + '</div>' +
        '<div class="info"><b>' + esc(p.nome) + '</b><span>' + esc(dataLonga(p.data)) + " · " + esc(p.servicoNome) + " · " + esc(barb) +
        " · " + esc(telBonito(p.telefone)) + '</span></div>' +
        '<div class="acoes">' +
        '<button type="button" class="btn btn-small btn-primary" data-pedido-confirmar="' + esc(p.id) + '">Confirmar</button>' +
        '<a class="btn btn-small" href="https://wa.me/' + esc(p.telefone) + '" target="_blank" rel="noopener">Conversar</a>' +
        '<button type="button" class="btn btn-small btn-perigo" data-pedido-recusar="' + esc(p.id) + '">Recusar</button>' +
        '</div></li>';
    }).join("");
  }

  async function usarPedido(p) {
    $("#erroForm").textContent = ""; $("#okForm").textContent = "";
    pedidoAtual = p;
    $("#nome").value = p.nome;
    $("#tel").value = telBonito(p.telefone);
    extra = p.servicoId === "combo-montado" || !servicos.some((x) => x.id === p.servicoId) ? { id: "combo-pedido", nome: "Combo: " + p.servicoNome, min: p.fim - p.inicio } : null;
    montarServicos();
    $("#servicoSel").value = extra ? extra.id : p.servicoId;
    $("#dia").value = p.data;
    await carregarDia();
    const serv = achaServ($("#servicoSel").value);
    let barbId = p.barbeiroId;
    if (barbId === "qualquer" || !barbeiros.some((b) => b.id === barbId)) {
      const livre = barbeiros.find((b) => !reservas.some((r) => r.barbeiroId === b.id && p.inicio < r.fim && p.inicio + serv.min > r.inicio));
      barbId = (livre || barbeiros[0]).id;
    }
    $("#barbeiroSel").value = barbId;
    desenharHoras();
    const opt = $("#hora").querySelector('option[value="' + p.inicio + '"]');
    const info = $("#infoPedido");
    info.hidden = false;
    info.textContent = "Pedido de " + p.nome + ": " + dataLonga(p.data) + " às " + horaFmt(p.inicio) +
      (p.barbeiroId === "qualquer" ? " (qualquer barbeiro, escolhi o primeiro livre)" : "") + ". Confira e toque em Confirmar e bloquear horário.";
    if (opt && !opt.disabled) {
      $("#hora").value = String(p.inicio);
    } else {
      $("#erroForm").textContent = "Esse horário não está livre para esse barbeiro. Escolha outro horário ou barbeiro e fale com o cliente.";
    }
    $("#formConfirmar").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  $("#listaPedidos").addEventListener("click", async (e) => {
    const c = e.target.closest("[data-pedido-confirmar]");
    const r = e.target.closest("[data-pedido-recusar]");
    if (c) {
      const p = pedidos.find((x) => x.id === c.dataset.pedidoConfirmar);
      if (p) usarPedido(p);
    } else if (r) {
      const p = pedidos.find((x) => x.id === r.dataset.pedidoRecusar);
      if (!p || !window.confirm("Recusar o pedido de " + p.nome + "? Ele sai desta lista (o cliente não é avisado automaticamente).")) return;
      try {
        await db.collection("pedidos").doc(p.id).update({ status: "recusado" });
        if (pedidoAtual && pedidoAtual.id === p.id) { pedidoAtual = null; $("#infoPedido").hidden = true; }
      } catch (err) {
        console.warn(err);
        $("#erroForm").textContent = "Não foi possível recusar o pedido. Tente de novo.";
      }
    }
  });

  async function carregarDia() {
    const dia = $("#dia").value;
    if (!dia) return;
    try {
      const snap = await db.collection("agendamentos").where("data", "==", dia).get();
      // cancelados ficam guardados para o histórico, mas não aparecem na agenda nem ocupam horário
      reservas = snap.docs.map((d) => Object.assign({ id: d.id }, d.data())).filter((r) => r.status !== "cancelado").sort((a, b) => a.inicio - b.inicio);
      $("#erroForm").textContent = "";
    } catch (e) {
      console.warn(e);
      reservas = [];
      $("#erroForm").textContent = "Não foi possível carregar a agenda. Confira se você está logado com o usuário do dono e se as regras do Firestore foram publicadas.";
    }
    desenharLista();
    desenharHoras();
  }

  function desenharLista() {
    $("#lista").innerHTML = reservas.map((r) => {
      if (r.tipo === "folga") {
        return '<li><div class="hora">' + (diaInteiro(r) ? "Folga" : horaFmt(r.inicio)) + '</div><div class="info"><b>' + esc(r.barbeiroNome) + '</b><span>' +
          (diaInteiro(r) ? "Todos os horários suspensos neste dia" : "Horários suspensos " + faixaFolga(r)) + '</span></div>' +
          '<div class="acoes"><button type="button" class="btn btn-small" data-cancelar="' + esc(r.id) + '">Reativar horários</button></div></li>';
      }
      const link = linkAviso(r);
      const aviso = link
        ? '<a class="btn btn-small" href="' + esc(link) + '" target="_blank" rel="noopener">Avisar cliente</a>'
        : '<span class="sem-tel">Sem telefone</span>';
      const faltou = r.status === "faltou";
      const finalizado = r.status === "atendido";
      // horários antigos (de antes do botão Finalizar) contam como atendidos quando o horário passa
      const antigoAtendido = !r.finalizar && !faltou && !finalizado && terminou(r);
      const id = esc(r.id);
      let botoes = "";
      // Pedir avaliação: depois de finalizar; depois de enviado, fica marcado (dá para reenviar)
      const linkAv = link && (finalizado || antigoAtendido) ? linkAvaliacao(r) : "";
      if (linkAv) {
        botoes += r.avaliacaoEnviada
          ? '<a class="btn btn-small btn-avaliado" href="' + esc(linkAv) + '" target="_blank" rel="noopener" data-avaliar="' + id + '" title="Toque para enviar de novo">✓ Avaliação pedida</a>'
          : '<a class="btn btn-small btn-primary" href="' + esc(linkAv) + '" target="_blank" rel="noopener" data-avaliar="' + id + '">★ Pedir avaliação</a>';
      }
      if (finalizado) {
        botoes += '<button type="button" class="btn btn-small btn-finalizado" data-finalizar="' + id + '" title="Toque para corrigir o valor ou desfazer">✓ Finalizado · ' + esc(moeda(valorDe(r))) + "</button>";
      } else if (faltou) {
        botoes += '<button type="button" class="btn btn-small btn-faltou" data-faltou="' + id + '" title="Toque para desfazer">✕ Faltou</button>';
      } else {
        // a partir do horário de início: Finalizar (quando terminar o serviço) e Faltou (se o cliente não veio)
        if (comecou(r) && !antigoAtendido) botoes += '<button type="button" class="btn btn-small btn-primary" data-finalizar="' + id + '">Finalizar</button>';
        if (comecou(r)) botoes += '<button type="button" class="btn btn-small" data-faltou="' + id + '">Faltou</button>';
        else botoes += aviso;
        // horário que já passou não se cancela: o atendimento aconteceu (ou use "Faltou")
        if (!terminou(r)) botoes += '<button type="button" class="btn btn-small btn-perigo" data-cancelar="' + id + '">Cancelar</button>';
      }
      const extra = r.status === "atendido" && r.extras ? " + " + esc(r.extras) : "";
      return '<li><div class="hora">' + horaFmt(r.inicio) + '</div>' +
        '<div class="info"><b>' + esc(r.nome) + '</b><span>' + esc(r.servicoNome) + extra + " · " + esc(r.barbeiroNome) + " · até " + horaFmt(r.fim) +
        (r.telefone ? " · " + esc(r.telefone) : "") + '</span></div>' +
        '<div class="acoes">' + botoes + '</div></li>';
    }).join("");
    $("#vazioDia").hidden = reservas.length > 0;
  }

  function desenharHoras() {
    const sel = $("#hora");
    const btn = $("#btnConfirmar");
    const dia = $("#dia").value;
    if (!dia) { sel.innerHTML = ""; return; }
    const h = CONFIG.horarios[parseISO(dia).getDay()];
    // Horários extras de datas especiais (CONFIG.extras, ex.: Corujão de Natal)
    const ex = (CONFIG.extras || []).find((x) => x && x.data === dia);
    const extras = ex ? ex.horas.map((t) => { const p = String(t).split(":").map(Number); return p[0] * 60 + (p[1] || 0); }) : [];
    if (!h && !extras.length) {
      sel.innerHTML = '<option value="">Fechado neste dia</option>';
      sel.disabled = true; btn.disabled = true;
      return;
    }
    sel.disabled = false; btn.disabled = false;
    const serv = achaServ($("#servicoSel").value);
    const barb = $("#barbeiroSel").value;
    const antes = sel.value;
    let opcoes = "";
    const horas = [];
    if (h) for (let m = h[0] * 60; m + serv.min <= h[1] * 60; m += CONFIG.passoMin) horas.push(m);
    extras.forEach((m) => { if (horas.indexOf(m) < 0) horas.push(m); });
    horas.sort((a, b) => a - b).forEach((m) => {
      const ocupado = reservas.some((r) => r.barbeiroId === barb && m < r.fim && m + serv.min > r.inicio);
      const tag = extras.indexOf(m) >= 0 ? " · " + ex.titulo + " (sinal " + ex.sinal + "%)" : "";
      opcoes += '<option value="' + m + '"' + (ocupado ? " disabled" : "") + ">" + horaFmt(m) + tag + (ocupado ? " (ocupado)" : "") + "</option>";
    });
    sel.innerHTML = opcoes || '<option value="">Sem horários</option>';
    if (antes && !sel.querySelector('option[value="' + antes + '"][disabled]')) sel.value = antes;
    else { const livre = sel.querySelector("option:not([disabled])"); if (livre) sel.value = livre.value; }
  }

  $("#dia").addEventListener("change", carregarDia);
  $("#hoje").addEventListener("click", () => { $("#dia").value = toISO(new Date()); carregarDia(); });
  $("#servicoSel").addEventListener("change", desenharHoras);
  $("#barbeiroSel").addEventListener("change", desenharHoras);

  // ---- Confirmar ----
  $("#formConfirmar").addEventListener("submit", async (e) => {
    e.preventDefault();
    const erro = $("#erroForm"), ok = $("#okForm");
    erro.textContent = ""; ok.textContent = "";
    const nome = $("#nome").value.trim();
    const dia = $("#dia").value;
    const serv = achaServ($("#servicoSel").value);
    const barb = barbeiros.find((b) => b.id === $("#barbeiroSel").value);
    const inicio = Number($("#hora").value);
    if (nome.length < 2) { erro.textContent = "Digite o nome do cliente."; $("#nome").focus(); return; }
    if (!dia || !$("#hora").value || Number.isNaN(inicio)) { erro.textContent = "Escolha o dia e o horário."; return; }
    const fim = inicio + serv.min;
    if (reservas.some((r) => r.barbeiroId === barb.id && inicio < r.fim && fim > r.inicio)) {
      erro.textContent = "Esse barbeiro já tem um horário que bate com esse.";
      return;
    }
    const ref = db.collection("agendamentos").doc();
    const lote = db.batch();
    const servId = serv.id === "combo-pedido" ? "combo-montado" : serv.id;
    const servNome = serv.id === "combo-pedido" ? serv.nome.replace(/^Combo: /, "") : serv.nome;
    lote.set(ref, {
      nome: nome, telefone: $("#tel").value.trim(),
      servicoId: servId, servicoNome: servNome,
      barbeiroId: barb.id, barbeiroNome: barb.nome,
      data: dia, inicio: inicio, fim: fim,
      preco: precoDe(servId, servNome),   // guardado agora: se a tabela mudar, o histórico continua certo
      status: "confirmado",
      finalizar: true,                    // o barbeiro marca "Finalizar" ao terminar; sem isso, vira "Não finalizado"
      criadoEm: firebase.firestore.FieldValue ? firebase.firestore.FieldValue.serverTimestamp() : null
    });
    lote.set(db.collection("ocupados").doc(ref.id), { data: dia, barbeiro: barb.id, inicio: inicio, fim: fim });
    const doPedido = pedidoAtual && pedidoAtual.nome.trim() === nome ? pedidoAtual : null;
    if (doPedido) lote.update(db.collection("pedidos").doc(doPedido.id), { status: "confirmado" });
    try {
      await lote.commit();
      if (doPedido) { pedidoAtual = null; $("#infoPedido").hidden = true; }
      if (extra) { extra = null; montarServicos(); desenharHoras(); }
      ok.textContent = "Confirmado: " + nome + ", " + horaFmt(inicio) + ". O horário já saiu do site." +
        (telZap($("#tel").value) ? " Use \"Avisar cliente\" na lista para mandar a confirmação no WhatsApp." : " Sem telefone, não dá para avisar pelo WhatsApp.");
      $("#nome").value = ""; $("#tel").value = "";
      await carregarDia();
    } catch (err) {
      console.warn(err);
      erro.textContent = "Não foi possível salvar. Confira a internet e as regras do Firestore.";
    }
  });

  // ---- Pedir avaliação: o link abre o WhatsApp; aqui só marca como enviado ----
  $("#lista").addEventListener("click", (e) => {
    const a = e.target.closest("[data-avaliar]");
    if (!a) return;
    const r = reservas.find((x) => x.id === a.dataset.avaliar);
    if (!r || r.avaliacaoEnviada) return;
    r.avaliacaoEnviada = true;
    setTimeout(desenharLista, 300);   // espera o WhatsApp abrir antes de redesenhar a lista
    db.collection("agendamentos").doc(r.id).update({ avaliacaoEnviada: true }).catch((err) => console.warn("Marcar avaliação:", err));
  });
  // ---- Finalizar atendimento ----
  // "35", "35,5", "R$ 61,75", "1.200,00" -> número; vazio -> null (a combinar); inválido -> NaN
  const lerValor = (t) => {
    let s = String(t || "").replace(/[R$\s]/g, "");
    if (!s) return null;
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    const n = Number(s);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
  };
  const valorTxt = (v) => (v == null ? "" : v.toFixed(2).replace(".", ","));
  let finAtual = null;
  function abrirFinalizar(r) {
    finAtual = r;
    const ja = r.status === "atendido";
    const previsto = typeof r.preco === "number" ? r.preco : r.preco === null ? null : precoDe(r.servicoId, r.servicoNome);
    $("#tituloFinalizar").textContent = ja ? "Atendimento finalizado" : "Finalizar atendimento";
    $("#finInfo").textContent = r.nome + " · " + r.servicoNome + " · " + r.barbeiroNome + " · " + horaFmt(r.inicio);
    $("#finValor").value = valorTxt(ja ? valorDe(r) : previsto);
    $("#finPrevisto").textContent = previsto == null ? "Serviço com valor a combinar: digite quanto foi cobrado." : "Previsto: " + moeda(previsto) + ". Mude se cobrou diferente.";
    $("#finExtras").value = ja ? r.extras || "" : "";
    $("#btnFinalizar").textContent = ja ? "Salvar" : "Finalizar";
    $("#finDesfazer").hidden = !ja;
    $("#erroFinalizar").textContent = "";
    const dlg = $("#dlgFinalizar");
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    setTimeout(() => $("#finValor").focus(), 50);
  }
  const fecharFinalizar = () => { const d = $("#dlgFinalizar"); if (d.close) d.close(); else d.removeAttribute("open"); finAtual = null; };
  $("#finVoltar").addEventListener("click", fecharFinalizar);
  $("#formFinalizar").addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = finAtual; if (!r) return;
    const v = lerValor($("#finValor").value);
    if (Number.isNaN(v)) { $("#erroFinalizar").textContent = "Digite o valor só com números, por exemplo 35 ou 61,75."; $("#finValor").focus(); return; }
    const dados = { status: "atendido", precoFinal: v, extras: $("#finExtras").value.trim().slice(0, 80),
      finalizadoEm: firebase.firestore.FieldValue.serverTimestamp() };
    const btn = $("#btnFinalizar"); btn.disabled = true;
    try {
      await db.collection("agendamentos").doc(r.id).update(dados);
      Object.assign(r, dados);
      fecharFinalizar();
      $("#okForm").textContent = "Finalizado: " + r.nome + ", " + moeda(v) + "." + (telZap(r.telefone) ? " Toque em Pedir avaliação para mandar o link do Google." : "");
      $("#erroForm").textContent = "";
      desenharLista();
    } catch (err) {
      console.warn(err);
      $("#erroFinalizar").textContent = "Não foi possível salvar. Confira a internet e tente de novo.";
    } finally { btn.disabled = false; }
  });
  $("#finDesfazer").addEventListener("click", async () => {
    const r = finAtual; if (!r) return;
    try {
      await db.collection("agendamentos").doc(r.id).update({ status: "confirmado" });
      r.status = "confirmado";
      fecharFinalizar();
      $("#okForm").textContent = "Finalização de " + r.nome + " desfeita.";
      desenharLista();
    } catch (err) {
      console.warn(err);
      $("#erroFinalizar").textContent = "Não foi possível desfazer. Tente de novo.";
    }
  });
  $("#lista").addEventListener("click", (e) => {
    const b = e.target.closest("[data-finalizar]");
    if (!b) return;
    const r = reservas.find((x) => x.id === b.dataset.finalizar);
    if (r) abrirFinalizar(r);
  });

  // ---- Faltou / desfazer ----
  $("#lista").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-faltou]");
    if (!b) return;
    const r = reservas.find((x) => x.id === b.dataset.faltou);
    if (!r) return;
    const novo = r.status === "faltou" ? "confirmado" : "faltou";
    b.disabled = true;
    try {
      await db.collection("agendamentos").doc(r.id).update({ status: novo });
      r.status = novo;
      $("#okForm").textContent = novo === "faltou" ? r.nome + " marcado como falta." : "Falta de " + r.nome + " desfeita.";
      $("#erroForm").textContent = "";
    } catch (err) {
      console.warn(err);
      $("#erroForm").textContent = "Não foi possível salvar. Tente de novo.";
    }
    desenharLista();
  });
  // Quando o serviço termina, o botão aparece sozinho (confere a cada minuto)
  setInterval(() => { if (!$("#telaAgenda").hidden && $("#dia").value === toISO(new Date())) desenharLista(); }, 60000);

  // ---- Cancelar ----
  $("#lista").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-cancelar]");
    if (!b) return;
    const r = reservas.find((x) => x.id === b.dataset.cancelar);
    if (r && r.tipo !== "folga" && terminou(r)) { $("#erroForm").textContent = "Esse horário já passou e não pode ser cancelado. Se o cliente não veio, use Faltou."; desenharLista(); return; }
    if (!r || !window.confirm(r.tipo === "folga" ? "Reativar os horários de " + r.barbeiroNome + " (" + faixaFolga(r) + ")?" : "Cancelar o horário de " + r.nome + " às " + horaFmt(r.inicio) + "? Ele volta a aparecer livre no site.")) return;
    try {
      const lote = db.batch();
      // folga é apagada; horário de cliente fica marcado como cancelado (vai para o histórico)
      if (r.tipo === "folga") lote.delete(db.collection("agendamentos").doc(r.id));
      else lote.update(db.collection("agendamentos").doc(r.id), { status: "cancelado", canceladoEm: firebase.firestore.FieldValue.serverTimestamp() });
      lote.delete(db.collection("ocupados").doc(r.id));
      await lote.commit();
      $("#okForm").textContent = r.tipo === "folga" ? "Horários do barbeiro reativados." : "Horário cancelado e liberado no site.";
      if (r.tipo === "folga") carregarFolgas();
      $("#erroForm").textContent = "";
      await carregarDia();
    } catch (err) {
      console.warn(err);
      $("#erroForm").textContent = "Não foi possível cancelar. Tente de novo.";
    }
  });
  // ---- Histórico: consulta os atendimentos de um período ----
  // "Não finalizado": horário novo que passou sem o barbeiro tocar em Finalizar. Os antigos (sem "finalizar") contam como atendidos.
  const situacao = (r) => (r.status === "cancelado" ? "Cancelado" : r.status === "faltou" ? "Faltou" : r.status === "atendido" ? "Atendido"
    : !terminou(r) ? "Agendado" : r.finalizar ? "Não finalizado" : "Atendido");
  const servicoTxt = (r) => r.servicoNome + (r.status === "atendido" && r.extras ? " + " + r.extras : "");
  const semAcento = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const dataCurta = (iso) => { const p = iso.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; };
  let histLista = [];

  function periodo(tipo) {
    const h = new Date();
    if (tipo === "hoje") return [h, h];
    if (tipo === "7") return [new Date(h.getFullYear(), h.getMonth(), h.getDate() - 6), h];
    if (tipo === "mes") return [new Date(h.getFullYear(), h.getMonth(), 1), h];
    return [new Date(h.getFullYear(), h.getMonth() - 1, 1), new Date(h.getFullYear(), h.getMonth(), 0)];   // mês passado
  }
  function iniciarHist() {
    if (!$("#formHist")) return;
    $("#histBarbeiro").innerHTML = '<option value="">Todos</option>' + barbeiros.map((b) => '<option value="' + esc(b.id) + '">' + esc(b.nome) + "</option>").join("");
    const p = periodo("mes");
    $("#histDe").value = toISO(p[0]); $("#histAte").value = toISO(p[1]);
  }

  // Agrupa e conta: devolve [{nome, qtd, valor}] do maior para o menor
  function ranking(lista, chave, nome) {
    const m = new Map();
    lista.forEach((r) => {
      const k = chave(r); if (!k) return;
      const g = m.get(k) || { nome: nome(r), qtd: 0, valor: 0 };
      g.qtd++; g.valor += valorDe(r) || 0; m.set(k, g);
    });
    return [...m.values()].sort((a, b) => b.qtd - a.qtd || b.valor - a.valor);
  }

  async function buscarHist() {
    const erro = $("#erroHist"); erro.textContent = "";
    const de = $("#histDe").value, ate = $("#histAte").value || de;
    if (!de) { erro.textContent = "Escolha a data inicial."; return; }
    if (ate < de) { erro.textContent = "A data final precisa ser igual ou depois da inicial."; return; }
    if ((parseISO(ate) - parseISO(de)) / 864e5 > 400) { erro.textContent = "Escolha um período de até 1 ano."; return; }
    const btn = $("#btnHist"); btn.disabled = true; btn.textContent = "Buscando…";
    try {
      const snap = await db.collection("agendamentos").where("data", ">=", de).where("data", "<=", ate).get();
      histLista = snap.docs.map((d) => Object.assign({ id: d.id }, d.data())).filter((r) => r.tipo !== "folga")
        .sort((a, b) => (a.data === b.data ? a.inicio - b.inicio : a.data < b.data ? -1 : 1));
      desenharHist();
    } catch (err) {
      console.warn(err);
      erro.textContent = "Não foi possível buscar o histórico. Confira a internet e o login.";
    } finally {
      btn.disabled = false; btn.textContent = "Buscar";
    }
  }

  // Aplica os filtros de barbeiro, situação e cliente sobre o que veio do período
  function filtrarHist() {
    const barb = $("#histBarbeiro").value, sit = $("#histSituacao").value;
    const busca = semAcento($("#histBusca").value.trim()), dig = $("#histBusca").value.replace(/\D/g, "");
    return histLista.filter((r) => {
      if (barb && r.barbeiroId !== barb) return false;
      if (sit === "validos" && (r.status === "cancelado" || r.status === "faltou")) return false;
      if (sit === "faltou" && r.status !== "faltou") return false;
      if (sit === "cancelado" && r.status !== "cancelado") return false;
      if (sit === "naoFinalizado" && situacao(r) !== "Não finalizado") return false;
      if (busca && !semAcento(r.nome).includes(busca) && !(dig.length >= 3 && String(r.telefone || "").replace(/\D/g, "").includes(dig))) return false;
      return true;
    });
  }

  function desenharHist() {
    const lista = filtrarHist();
    // números do resumo: só contam atendimentos válidos (sem faltas e cancelados), respeitando barbeiro e cliente
    const base = histLista.filter((r) => ($("#histBarbeiro").value ? r.barbeiroId === $("#histBarbeiro").value : true));
    const validos = lista.filter((r) => r.status !== "cancelado" && r.status !== "faltou");
    const atendidos = validos.filter((r) => r.status === "atendido" || terminou(r));
    const fat = validos.reduce((a, r) => a + (valorDe(r) || 0), 0);
    const comPreco = validos.filter((r) => valorDe(r) != null).length;
    const faltas = base.filter((r) => r.status === "faltou").length, canc = base.filter((r) => r.status === "cancelado").length;
    const porVir = validos.length - atendidos.length;
    const naoFin = validos.filter((r) => situacao(r) === "Não finalizado").length;
    const notaAt = [porVir ? porVir + " ainda por vir" : "", naoFin ? naoFin + " não finalizado(s)" : ""].filter(Boolean).join(" · ") || "no período";
    $("#histCards").innerHTML = [
      ["Atendimentos", validos.length, notaAt],
      ["Faturamento", moeda(fat), porVir ? "inclui os agendados" : "no período"],
      ["Ticket médio", comPreco ? moeda(fat / comPreco) : "—", "por atendimento"],
      ["Faltas · cancelados", faltas + " · " + canc, "no período"]
    ].map((c) => '<div class="hist-card"><span>' + c[0] + "</span><b>" + esc(c[1]) + "</b><small>" + esc(c[2]) + "</small></div>").join("");

    const rank = (el, itens, vazio) => {
      $(el).innerHTML = itens.length ? itens.slice(0, 5).map((g) => '<li><span>' + esc(g.nome) + '</span><b>' + g.qtd + "×</b>" +
        (g.valor ? "<small>" + moeda(g.valor) + "</small>" : "<small></small>") + "</li>").join("") : '<li class="vazio">' + vazio + "</li>";
    };
    rank("#histBarbeiros", ranking(validos, (r) => r.barbeiroId, (r) => r.barbeiroNome), "Nenhum atendimento.");
    rank("#histServicos", ranking(validos, (r) => r.servicoNome, (r) => r.servicoNome), "Nenhum atendimento.");
    rank("#histClientes", ranking(validos, (r) => telZap(r.telefone) || semAcento(r.nome), (r) => r.nome).filter((g) => g.qtd > 1), "Nenhum cliente voltou no período.");

    $("#histConta").textContent = "(" + lista.length + ")";
    $("#histLinhas").innerHTML = lista.length ? lista.map((r) => {
      const s = situacao(r);
      return "<tr" + (s === "Cancelado" || s === "Faltou" ? ' class="riscado"' : "") + "><td>" + dataCurta(r.data) + "</td><td>" + horaFmt(r.inicio) +
        "</td><td>" + esc(r.nome) + "</td><td>" + esc(telBonito(r.telefone)) + "</td><td>" + esc(servicoTxt(r)) + "</td><td>" + esc(r.barbeiroNome) +
        '</td><td class="num">' + moeda(valorDe(r)) + '</td><td><span class="sit sit-' + semAcento(s).replace(/\s+/g, "-") + '">' + s + "</span></td>" +
        '<td><button type="button" class="hist-excluir" data-excluir="' + esc(r.id) + '" title="Apagar de vez (para testes ou lançamento errado)">Excluir</button></td></tr>';
    }).join("") : '<tr><td colspan="9" class="vazio">Nenhum atendimento com esses filtros.</td></tr>';
    const semPrecoSalvo = lista.filter((r) => typeof r.preco !== "number" && r.preco !== null).length;
    $("#histNota").textContent = semPrecoSalvo ? semPrecoSalvo + " atendimento(s) antigo(s) sem preço salvo: o valor mostrado é o da tabela atual." : "";
    $("#histResultado").hidden = false;
  }

  // Planilha: CSV com ";" e vírgula decimal (abre direto no Excel em português)
  function baixarCsv() {
    const lista = filtrarHist();
    const cel = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const linhas = [["Data", "Hora", "Fim", "Cliente", "Telefone", "Serviço", "Acréscimo", "Barbeiro", "Valor", "Situação"].map(cel).join(";")]
      .concat(lista.map((r) => { const v = valorDe(r);
        return [dataCurta(r.data), horaFmt(r.inicio), horaFmt(r.fim), r.nome, telBonito(r.telefone), r.servicoNome,
          r.status === "atendido" ? r.extras || "" : "", r.barbeiroNome,
          v == null ? "" : v.toFixed(2).replace(".", ","), situacao(r)].map(cel).join(";"); }));
    const blob = new Blob(["﻿" + linhas.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "historico-" + $("#histDe").value + "-a-" + ($("#histAte").value || $("#histDe").value) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // (se o navegador ainda tiver o admin.html antigo, sem o histórico, o resto do painel continua funcionando)
  if ($("#formHist")) {
  $("#formHist").addEventListener("submit", (e) => { e.preventDefault(); buscarHist(); });
  document.querySelector(".hist-rapido").addEventListener("click", (e) => {
    const b = e.target.closest("[data-periodo]"); if (!b) return;
    const p = periodo(b.dataset.periodo);
    $("#histDe").value = toISO(p[0]); $("#histAte").value = toISO(p[1]);
    buscarHist();
  });
  // barbeiro, situação e cliente filtram na hora, sem buscar de novo
  ["#histBarbeiro", "#histSituacao"].forEach((s) => $(s).addEventListener("change", () => { if (histLista.length || !$("#histResultado").hidden) desenharHist(); }));
  $("#histBusca").addEventListener("input", () => { if (!$("#histResultado").hidden) desenharHist(); });
  $("#histCsv").addEventListener("click", baixarCsv);
  // Excluir registro: apaga de vez (só para testes ou lançamento errado; atendimento de verdade usa Faltou ou Cancelar)
  $("#histLinhas").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-excluir]");
    if (!b) return;
    const r = histLista.find((x) => x.id === b.dataset.excluir);
    if (!r) return;
    if (!window.confirm("Excluir de vez o registro de " + r.nome + " (" + dataCurta(r.data) + " às " + horaFmt(r.inicio) + ")?\n\n" +
      "Use só para testes ou lançamento errado. O registro some do histórico e não dá para recuperar.")) return;
    b.disabled = true;
    try {
      const lote = db.batch();
      lote.delete(db.collection("agendamentos").doc(r.id));
      lote.delete(db.collection("ocupados").doc(r.id));
      await lote.commit();
      histLista = histLista.filter((x) => x.id !== r.id);
      desenharHist();
      $("#erroHist").textContent = "";
      if ($("#dia").value === r.data) carregarDia();
    } catch (err) {
      console.warn(err);
      b.disabled = false;
      $("#erroHist").textContent = "Não foi possível excluir. Tente de novo.";
    }
  });
  }

  // ---- Folga do barbeiro: suspende os horários dele no dia inteiro ou num intervalo (a barbearia continua aberta) ----
  const diaInteiro = (f) => f.inicio <= 0 && f.fim >= 1440;
  const faixaFolga = (f) => (diaInteiro(f) ? "dia inteiro" : "das " + horaFmt(f.inicio) + " às " + horaFmt(f.fim));
  // opções de horário (06:00 às 24:00, no mesmo passo da agenda)
  function montarHorasFolga() {
    const passo = CONFIG.passoMin || 30, ops = [];
    for (let m = 360; m <= 1440; m += passo) ops.push(m);
    $("#folgaDas").innerHTML = '<option value="">Dia inteiro</option>' + ops.filter((m) => m < 1440).map((m) => '<option value="' + m + '">' + horaFmt(m) + "</option>").join("");
    desenharAteFolga();
  }
  function desenharAteFolga() {
    const das = $("#folgaDas").value, sel = $("#folgaAteHora"), antes = sel.value;
    if (das === "") { sel.innerHTML = '<option value="">—</option>'; sel.disabled = true; return; }
    const passo = CONFIG.passoMin || 30, ops = [];
    for (let m = Number(das) + passo; m <= 1440; m += passo) ops.push(m);
    sel.innerHTML = ops.map((m) => '<option value="' + m + '">' + horaFmt(m) + "</option>").join("");
    sel.disabled = false;
    if (antes && ops.indexOf(Number(antes)) >= 0) sel.value = antes;
    else sel.value = String(Math.min(Number(das) + 60, ops[ops.length - 1]));   // padrão: 1 hora
  }
  if ($("#folgaDas")) { $("#folgaDas").addEventListener("change", desenharAteFolga); }
  // Grava um "ocupados" de dia inteiro (00:00 às 24:00) para aquele barbeiro. O site já esconde os horários dele.
  let folgas = [];
  async function carregarFolgas() {
    try {
      const snap = await db.collection("agendamentos").where("tipo", "==", "folga").get();
      const hoje = toISO(new Date());
      folgas = snap.docs.map((d) => Object.assign({ id: d.id }, d.data())).filter((f) => f.data >= hoje)
        .sort((x, y) => (x.data === y.data ? (x.inicio - y.inicio || (x.barbeiroNome < y.barbeiroNome ? -1 : 1)) : x.data < y.data ? -1 : 1));
    } catch (e) { console.warn(e); folgas = []; }
    desenharFolgas();
  }
  function desenharFolgas() {
    $("#vazioFolgas").hidden = folgas.length > 0;
    $("#listaFolgas").innerHTML = folgas.map((f) => {
      const d = parseISO(f.data);
      return '<li><div class="hora">' + pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + '</div>' +
        '<div class="info"><b>' + esc(f.barbeiroNome) + '</b><span>' + esc(dataLonga(f.data)) + " · " + esc(faixaFolga(f)) + '</span></div>' +
        '<div class="acoes"><button type="button" class="btn btn-small" data-folga-reativar="' + esc(f.id) + '">Reativar horários</button></div></li>';
    }).join("");
  }
  $("#formFolga").addEventListener("submit", async (e) => {
    e.preventDefault();
    const erro = $("#erroFolga"), ok = $("#okFolga");
    erro.textContent = ""; ok.textContent = "";
    const barb = barbeiros.find((b) => b.id === $("#folgaBarbeiro").value);
    const de = $("#folgaData").value;
    const ate = $("#folgaAte").value || de;
    if (!barb || !de) { erro.textContent = "Escolha o barbeiro e o dia."; return; }
    if (ate < de) { erro.textContent = "A data final precisa ser igual ou depois da inicial."; return; }
    // intervalo de horas (vazio = dia inteiro)
    const dasTxt = $("#folgaDas") ? $("#folgaDas").value : "";
    const ini = dasTxt === "" ? 0 : Number(dasTxt);
    const fimF = dasTxt === "" ? 1440 : Number($("#folgaAteHora").value);
    if (!(fimF > ini)) { erro.textContent = "O horário final precisa ser depois do inicial."; return; }
    const faixa = faixaFolga({ inicio: ini, fim: fimF });
    const dias = [];
    for (let d = parseISO(de); toISO(d) <= ate && dias.length <= 60; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      if (CONFIG.horarios[d.getDay()]) dias.push(toISO(d));   // pula os dias em que a barbearia fecha
    }
    if (dias.length > 60) { erro.textContent = "Escolha no máximo 60 dias de uma vez."; return; }
    if (!dias.length) { erro.textContent = "A barbearia fecha em todos esses dias, não precisa suspender."; return; }
    const btn = $("#btnFolga");
    btn.disabled = true;
    try {
      // avisa se o barbeiro já tem cliente marcado nesses dias (os clientes continuam marcados)
      let marcados = 0;
      for (const dia of dias) {
        const snap = await db.collection("agendamentos").where("data", "==", dia).get();
        marcados += snap.docs.filter((d) => { const x = d.data(); return x.tipo !== "folga" && x.status !== "cancelado" && x.barbeiroId === barb.id && x.inicio < fimF && x.fim > ini; }).length;
      }
      if (marcados && !window.confirm(barb.nome + " já tem " + marcados + " cliente(s) marcado(s) nesse período (" + faixa + "). Eles continuam marcados e você precisa avisá-los. Suspender os horários mesmo assim?")) return;
      const lote = db.batch();
      dias.forEach((dia) => {
        const id = "folga_" + barb.id + "_" + dia + (dasTxt === "" ? "" : "_" + ini + "-" + fimF);
        lote.set(db.collection("agendamentos").doc(id), {
          tipo: "folga", nome: "", telefone: "", servicoId: "", servicoNome: "",
          barbeiroId: barb.id, barbeiroNome: barb.nome, data: dia, inicio: ini, fim: fimF,
          criadoEm: firebase.firestore.FieldValue.serverTimestamp()
        });
        lote.set(db.collection("ocupados").doc(id), { data: dia, barbeiro: barb.id, inicio: ini, fim: fimF });
      });
      await lote.commit();
      ok.textContent = barb.nome + ": horários suspensos (" + faixa + ") em " + dias.length + " dia(s). Eles já sumiram do site.";
      $("#folgaAte").value = "";
      await Promise.all([carregarFolgas(), carregarDia()]);
    } catch (err) {
      console.warn(err);
      erro.textContent = "Não foi possível suspender. Confira a internet e as regras do Firestore.";
    } finally {
      btn.disabled = false;
    }
  });
  $("#listaFolgas").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-folga-reativar]");
    if (!b) return;
    const f = folgas.find((x) => x.id === b.dataset.folgaReativar);
    if (!f || !window.confirm("Reativar os horários de " + f.barbeiroNome + " em " + dataLonga(f.data) + " (" + faixaFolga(f) + ")? Eles voltam a aparecer no site.")) return;
    try {
      const lote = db.batch();
      lote.delete(db.collection("agendamentos").doc(f.id));
      lote.delete(db.collection("ocupados").doc(f.id));
      await lote.commit();
      $("#okFolga").textContent = "Horários de " + f.barbeiroNome + " reativados."; $("#erroFolga").textContent = "";
      await Promise.all([carregarFolgas(), carregarDia()]);
    } catch (err) {
      console.warn(err);
      $("#erroFolga").textContent = "Não foi possível reativar. Tente de novo.";
    }
  });
})();
window.addEventListener('load', () => {
    const preloader = document.getElementById('preloader');
    setTimeout(() => {
        preloader.classList.add('ocultar');
    }, 1500); 
});