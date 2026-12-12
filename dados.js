// ---- Dados da barbearia: edite aqui (usados pela página e pelo painel admin.html) ----
  const CONFIG = {
    nome: "T2 Barbershop",
    whatsapp: "5585994471125",           // código do país + DDD + número, só dígitos
    outroTelefone: "(85) 99244-8611",
    instagram: "t2barbershop",
    mostrarLogo: true,                   // false esconde a logo do topo (arquivo: image/logo.jpg)
    endereco: "Av. Gov. Leonel Brizola, 508",
    // dia da semana (0 = domingo): [abre, fecha] em horas, ou null se fechado
    horarios: { 0: null, 1: [9, 20], 2: [9, 20], 3: [9, 20], 4: [9, 20], 5: [9, 20], 6: null },
    // texto no lugar de "Fechado" para dias sem agendamento pelo site (6 = sábado). Apague a linha para voltar a "Fechado".
    avisoDia: { 6: "Somente presencial" },
    // Fotos dos trabalhos: use a pasta "image" ao lado deste arquivo e
    // coloque as fotos lá. Em "src" vai o caminho; em "legenda", o nome do corte.
    // Para tirar a galeria, deixe a lista vazia: galeria: []
    galeria: [
      { src: "image/galeria-social-degrade.jpg", legenda: "Social com degradê" },
      { src: "image/galeria-degrade-barba.jpg", legenda: "Degradê com barba" },
      { src: "image/galeria-degrade-navalhado.jpg", legenda: "Degradê navalhado" },
      { src: "image/corte-2.jpg", legenda: "Corte clássico" },
      { src: "image/barba-1.jpg", legenda: "Barba na toalha quente" },
      { src: "image/corte-3.jpg", legenda: "Corte + barba" },
      { src: "image/corte-4.jpg", legenda: "Pigmentação" },
      { src: "image/corte-5.jpg", legenda: "Social na tesoura" }
    ],
    descontoCombo: 0,      // % de desconto quando o cliente monta um combo (2 ou mais serviços). 0 desliga.
    // Como chegar (rodapé): coordenadas e link da ficha da T2 no Google Maps
    mapa: {
      coord: "-3.8316388,-38.5219083",
      bairro: "Jangurussu, Fortaleza - CE, 60866-190",
      link: "https://www.google.com/maps/place/T2+BARBERSHOP/@-3.8316388,-38.5219083,17z/data=!4m6!3m5!1s0x7c75139c2e757b7:0xe79197d25e593d39!8m2!3d-3.8316388!4d-38.5219083",
      // Link direto de avaliação do Google (abre a janela de estrelas). Feito com o Place ID da T2 no Google Maps.
      // Também serve o link de "Pedir avaliações" do Perfil da Empresa. Vazio = abre a barbearia no Google.
      avaliar: "https://search.google.com/local/writereview?placeid=ChIJt1fnwjlRxwcROT1ZXtKXkec"
    },
    // Horários extras em datas especiais (ex.: Corujão de Natal). Somam-se ao expediente normal do dia.
    // A seção some do site sozinha depois que a data passa. Para tirar antes, deixe: extras: []
    extras: [
      {
        data: "2026-12-23",
        titulo: "Corujão",
        subtitulo: "Especial de Natal",
        horas: ["20:00", "20:40", "21:20", "22:00", "22:40", "23:00"],
        sinal: 50,                         // % do valor pago antecipado para garantir o horário
        imagem: "image/corujao-natal-quarta.jpg", // arte da campanha ("" para não mostrar)
        // aviso de não comparecimento (aparece no site, no resumo, no Pix e na mensagem). "" para não mostrar
        regra: "Se você não comparecer no horário agendado, perde o valor do sinal."
      }
    ],
    // Pix para o sinal dos horários extras: cole aqui o "Pix copia e cola" da conta (sem valor).
    // O site gera o QR Code e o copia e cola já com o valor do sinal de cada pedido. Deixe "" para não mostrar.
    pix: "00020126580014br.gov.bcb.pix0136d61c294f-1e7a-4dae-ae0f-4074659da2705204000053039865802BR5919TIAGO SOARES MENDES60085500035362070503***63041963",
    passoMin: 30,          // intervalo entre horários
    antecedenciaMin: 30    // antecedência mínima para agendar no mesmo dia
  };
  // preco: null mostra "Sob consulta". min é o tempo estimado de cada atendimento.
  const SERVICOS = [
    { id: "social",  nome: "Social",           desc: "Corte social na tesoura ou máquina.",           min: 30, preco: 25 },
    { id: "degrade", nome: "Degradê",          desc: "Degradê na régua.",                             min: 40, preco: 30 },
    { id: "navalha", nome: "Navalhado",        desc: "Corte com acabamento na navalha.",              min: 45, preco: 35 },
    { id: "sobr",    nome: "Sobrancelha",      desc: "Limpeza e alinhamento.",                        min: 15, preco: 15 },
    { id: "infantil",nome: "Infantil",         desc: "Corte para crianças.",                          min: 30, preco: 30 },
    { id: "barba",   nome: "Barba",            desc: "Barba alinhada na navalha.",                    min: 30, preco: 20 },
    { id: "terapia", nome: "Barba terapia",    desc: "Toalha quente, esfoliação e hidratação.",       min: 45, preco: 40 },
    { id: "pigm",    nome: "Pigmentação",      desc: "Preenche falhas e realça o desenho.",           min: 30, preco: 40 },
    { id: "tintura", nome: "Tintura",          desc: "Coloração do cabelo ou da barba.",              min: 60, preco: 50 },
    { id: "luzes",   nome: "Luzes",            desc: "Valor combinado conforme o cabelo.",            min: 90, preco: null }
  ];
  // whatsapp: número do barbeiro (código do país + DDD + número, só dígitos).
  // Se o barbeiro for escolhido, o pedido vai para o número dele.
  // Deixe "" para usar o número da barbearia (CONFIG.whatsapp). "Qualquer barbeiro" sempre usa o da barbearia.
  // pix: "Pix copia e cola" do barbeiro (sem valor). O sinal dos horários extras cai na conta dele.
  // Deixe "" para usar o Pix geral (CONFIG.pix). "Qualquer barbeiro" sempre usa o Pix geral.
  const BARBEIROS = [
    { id: "qualquer", nome: "Qualquer barbeiro" },
    { id: "thiago", nome: "Thiago", fn: "Corte, barba e sobrancelha.", whatsapp: "", pix: "" },
    // Pix do Thiego: chave celular (85) 99697-8191, recebedor TIEGO SOARES
    { id: "thiego", nome: "Thiego", fn: "Corte, barba e sobrancelha.", whatsapp: "", pix: "00020126360014br.gov.bcb.pix0114+55859969781915204000053039865802BR5912TIEGO SOARES6009FORTALEZA62070503***63040C40" }
  ];