
(() => {
  "use strict";

  /* =========================================
     BOOKVERSE
     Aplicação principal
  ========================================= */

  const CONFIG = window.BOOKVERSE_CONFIG || {};

  const SUPABASE_URL = CONFIG.SUPABASE_URL;
  const SUPABASE_KEY = CONFIG.SUPABASE_ANON_KEY;
  const GOOGLE_BOOKS_API_KEY = CONFIG.GOOGLE_BOOKS_API_KEY || "";

  const $ = (selector) => document.querySelector(selector);

  const state = {
    supabase: null,
    user: null,
    books: [],
    featured: [],
    selectedCategory: "all",
    searchQuery: "",
    sort: "relevance",
    loading: false,
    requestNumber: 0,
    authMode: "login",
    theme: localStorage.getItem("bookverse-theme") || "dark"
  };

  const el = {
    themeToggle: $("#themeToggle"),
    mobileMenuToggle: $("#mobileMenuToggle"),
    mainNav: $(".main-nav"),

    userLabel: $("#userLabel"),
    loginOpen: $("#loginOpen"),
    signupOpen: $("#signupOpen"),
    logoutBtn: $("#logoutBtn"),

    authDialog: $("#authDialog"),
    authTitle: $("#authTitle"),
    authDescription: $("#authDescription"),
    authForm: $("#authForm"),
    nameField: $("#nameField"),
    displayName: $("#displayName"),
    email: $("#email"),
    password: $("#password"),
    authSubmit: $("#authSubmit"),
    switchAuth: $("#switchAuth"),
    forgotPassword: $("#forgotPassword"),
    authMessage: $("#authMessage"),

    searchForm: $("#searchForm"),
    searchInput: $("#searchInput"),
    clearSearch: $("#clearSearch"),
    categoryChips: $("#categoryChips"),
    bookGrid: $("#bookGrid"),
    featuredGrid: $("#featuredGrid"),
    catalogStatus: $("#catalogStatus"),
    resultsCount: $("#resultsCount"),
    sortBooks: $("#sortBooks"),

    bookDialog: $("#bookDialog"),
    bookDetails: $("#bookDetails"),

    toast: $("#toast"),
    year: $("#year")
  };

  /* =========================================
     UTILIDADES
  ========================================= */

  function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function notify(message) {
    if (!el.toast) {
      console.log(message);
      return;
    }

    el.toast.textContent = message;
    el.toast.classList.add("show");

    clearTimeout(notify.timer);

    notify.timer = setTimeout(() => {
      el.toast.classList.remove("show");
    }, 3200);
  }

  function setStatus(message) {
    if (el.catalogStatus) {
      el.catalogStatus.textContent = message;
    }
  }

  function setAuthMessage(message, isError = false) {
    if (!el.authMessage) return;

    el.authMessage.textContent = message;
    el.authMessage.style.color = isError
      ? "var(--danger)"
      : "var(--success)";
  }

  function openDialog(dialog) {
    if (!dialog) return;

    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }

  function closeDialog(dialog) {
    if (!dialog) return;

    if (typeof dialog.close === "function") {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  }

  function getCover(book) {
    return book.cover ||
      "https://placehold.co/400x600/24212c/d5b477?text=BOOKVERSE";
  }

  function getRating(book) {
    const rating = Number(book.rating || 0);
    return Number.isFinite(rating)
      ? Math.max(0, Math.min(5, rating))
      : 0;
  }

  function renderStars(rating) {
    const rounded = Math.round(getRating({ rating }));

    return `
      <span class="book-rating" aria-label="Avaliação ${rating.toFixed(1)} de 5">
        <span class="stars">${"★".repeat(rounded)}${"☆".repeat(5 - rounded)}</span>
        <span class="rating-number">
          ${rating > 0 ? rating.toFixed(1) : "Sem avaliações"}
        </span>
      </span>
    `;
  }

  function normalizeBook(book) {
    return {
      id: book.id || book.googleId || "",
      googleId: book.googleId || book.id || "",
      title: book.title || "Livro sem título",
      author: book.author || "Autor desconhecido",
      description: book.description || "Sinopse não disponível.",
      cover: book.cover || "",
      categories: book.categories || [],
      rating: getRating({ rating: book.rating }),
      ratingsCount: Number(book.ratingsCount || 0),
      previewLink: book.previewLink || "",
      infoLink: book.infoLink || "",
      publisher: book.publisher || "",
      publishedDate: book.publishedDate || "",
      pageCount: Number(book.pageCount || 0)
    };
  }

  /* =========================================
     TEMA CLARO E ESCURO
  ========================================= */

  function applyTheme(theme) {
    state.theme = theme;

    document.documentElement.dataset.theme = theme;

    localStorage.setItem("bookverse-theme", theme);

    if (el.themeToggle) {
      el.themeToggle.textContent = theme === "dark" ? "☀" : "☾";

      el.themeToggle.setAttribute(
        "aria-label",
        theme === "dark"
          ? "Ativar modo claro"
          : "Ativar modo escuro"
      );
    }

    const themeColor = document.querySelector(
      'meta[name="theme-color"]'
    );

    if (themeColor) {
      themeColor.content = theme === "dark"
        ? "#17151d"
        : "#f6f3ef";
    }
  }

  function toggleTheme() {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  }

  /* =========================================
     MENU MOBILE
  ========================================= */

  function toggleMobileMenu() {
    if (!el.mainNav) return;

    const opened = el.mainNav.classList.toggle("open");

    if (el.mobileMenuToggle) {
      el.mobileMenuToggle.textContent = opened ? "×" : "☰";

      el.mobileMenuToggle.setAttribute(
        "aria-expanded",
        String(opened)
      );
    }
  }

  function closeMobileMenu() {
    el.mainNav?.classList.remove("open");

    if (el.mobileMenuToggle) {
      el.mobileMenuToggle.textContent = "☰";
      el.mobileMenuToggle.setAttribute("aria-expanded", "false");
    }
  }

  /* =========================================
     SUPABASE E AUTENTICAÇÃO
  ========================================= */

  function initializeSupabase() {
    if (!window.supabase) {
      console.warn("Biblioteca Supabase não carregada.");
      return;
    }

    if (!SUPABASE_URL || !SUPABASE_KEY) {
      console.warn("Configuração do Supabase incompleta.");
      return;
    }

    state.supabase = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_KEY
    );
  }

  function updateAccountUI() {
    const loggedIn = Boolean(state.user);

    if (el.userLabel) {
      el.userLabel.textContent = loggedIn
        ? state.user.user_metadata?.display_name ||
          state.user.email ||
          "Minha conta"
        : "Visitante";
    }

    if (el.loginOpen) {
      el.loginOpen.hidden = loggedIn;
    }

    if (el.signupOpen) {
      el.signupOpen.hidden = loggedIn;
    }

    if (el.logoutBtn) {
      el.logoutBtn.hidden = !loggedIn;
    }
  }

  function openAuth(mode = "login") {
    if (!state.supabase) {
      notify("A autenticação ainda não está configurada.");
      return;
    }

    state.authMode = mode;

    const signup = mode === "signup";

    if (el.authTitle) {
      el.authTitle.textContent = signup
        ? "Crie sua conta"
        : "Entre no seu universo";
    }

    if (el.authDescription) {
      el.authDescription.textContent = signup
        ? "Sua próxima história começa com uma conta."
        : "Acesse sua conta para continuar.";
    }

    if (el.authSubmit) {
      el.authSubmit.textContent = signup
        ? "Criar minha conta"
        : "Entrar";
    }

    if (el.nameField) {
      el.nameField.hidden = !signup;
    }

    if (el.forgotPassword) {
      el.forgotPassword.hidden = signup;
    }

    if (el.switchAuth) {
      el.switchAuth.textContent = signup
        ? "Já tenho uma conta. Entrar"
        : "Ainda não tenho conta? Criar conta";
    }

    if (el.password) {
      el.password.autocomplete = signup
        ? "new-password"
        : "current-password";
    }

    setAuthMessage("");
    openDialog(el.authDialog);
  }

  async function refreshUser() {
    if (!state.supabase) return;

    const { data, error } = await state.supabase.auth.getUser();

    if (error) {
      console.warn("Erro ao consultar usuário:", error.message);
    }

    state.user = data?.user || null;

    updateAccountUI();
  }

  async function handleAuth(event) {
    event.preventDefault();

    if (!state.supabase) {
      setAuthMessage("Supabase não está configurado.", true);
      return;
    }

    const email = el.email?.value.trim();
    const password = el.password?.value;
    const displayName = el.displayName?.value.trim();

    if (!email || !password) {
      setAuthMessage("Preencha seu email e sua senha.", true);
      return;
    }

    if (password.length < 8) {
      setAuthMessage("A senha precisa ter pelo menos 8 caracteres.", true);
      return;
    }

    if (state.authMode === "signup" && !displayName) {
      setAuthMessage("Digite seu nome.", true);
      return;
    }

    if (el.authSubmit) {
      el.authSubmit.disabled = true;
      el.authSubmit.textContent = "Aguarde...";
    }

    try {
      if (state.authMode === "signup") {
        const redirectURL = new URL(
          "index.html",
          window.location.href
        ).href;

        const { data, error } = await state.supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: redirectURL,
            data: {
              display_name: displayName
            }
          }
        });

        if (error) throw error;

        if (data.session) {
          state.user = data.user;
          updateAccountUI();
          closeDialog(el.authDialog);
          notify("Conta criada com sucesso!");
        } else {
          setAuthMessage(
            "Cadastro realizado! Verifique seu email e a pasta de spam."
          );
        }
      } else {
        const { data, error } =
          await state.supabase.auth.signInWithPassword({
            email,
            password
          });

        if (error) throw error;

        state.user = data.user;
        updateAccountUI();

        closeDialog(el.authDialog);
        notify("Login realizado com sucesso!");
      }
    } catch (error) {
      console.error("BOOKVERSE Auth:", error);

      setAuthMessage(
        error.message || "Não foi possível concluir a operação.",
        true
      );
    } finally {
      if (el.authSubmit) {
        el.authSubmit.disabled = false;
        el.authSubmit.textContent =
          state.authMode === "signup"
            ? "Criar minha conta"
            : "Entrar";
      }
    }
  }

  async function resetPassword() {
    if (!state.supabase) return;

    const email = el.email?.value.trim();

    if (!email) {
      setAuthMessage("Digite seu email primeiro.", true);
      return;
    }

    try {
      const redirectURL = new URL(
        "index.html",
        window.location.href
      ).href;

      const { error } =
        await state.supabase.auth.resetPasswordForEmail(email, {
          redirectTo: redirectURL
        });

      if (error) throw error;

      setAuthMessage(
        "Se o email estiver cadastrado, você receberá as instruções. Verifique o spam."
      );
    } catch (error) {
      setAuthMessage(error.message, true);
    }
  }

  async function logout() {
    if (!state.supabase) return;

    const { error } = await state.supabase.auth.signOut();

    if (error) {
      notify("Não foi possível sair da conta.");
      return;
    }

    state.user = null;
    updateAccountUI();

    notify("Você saiu da sua conta.");
  }

  /* =========================================
     GOOGLE BOOKS API
  ========================================= */

  function mapGoogleBook(item) {
    const info = item.volumeInfo || {};

    let cover =
      info.imageLinks?.thumbnail ||
      info.imageLinks?.smallThumbnail ||
      "";

    if (cover) {
      cover = cover
        .replace("http://", "https://")
        .replace("&edge=curl", "");
    }

    return normalizeBook({
      id: item.id,
      googleId: item.id,
      title: info.title,
      author: info.authors?.join(", "),
      description: info.description,
      cover,
      categories: info.categories || [],
      rating: info.averageRating || 0,
      ratingsCount: info.ratingsCount || 0,
      previewLink: info.previewLink,
      infoLink: info.infoLink,
      publisher: info.publisher,
      publishedDate: info.publishedDate,
      pageCount: info.pageCount
    });
  }

  async function googleBooksRequest(query, maxResults = 30) {
    const params = new URLSearchParams({
      q: query,
      maxResults: String(maxResults),
      printType: "books",
      orderBy: "relevance",
      langRestrict: "pt"
    });

    if (GOOGLE_BOOKS_API_KEY) {
      params.set("key", GOOGLE_BOOKS_API_KEY);
    }

    const response = await fetch(
      `https://www.googleapis.com/books/v1/volumes?${params}`
    );

    if (!response.ok) {
      throw new Error(
        `Erro ao consultar Google Books: ${response.status}`
      );
    }

    const result = await response.json();

    return (result.items || []).map(mapGoogleBook);
  }

  /* =========================================
     CATEGORIAS
  ========================================= */

  const CATEGORY_SEARCH = {
    all: "subject:fiction",
    fiction: "subject:fiction",
    fantasy: "subject:fantasy",
    romance: "subject:romance",
    mystery: "subject:mystery",
    horror: "subject:horror",
    science: "subject:science_fiction",
    business: "subject:business",
    manga: "subject:comics"
  };

  function categoryMatches(book, category) {
    if (category === "all") return true;

    const text = [
      book.title,
      book.author,
      ...(book.categories || [])
    ].join(" ").toLowerCase();

    const terms = {
      fiction: ["fiction", "ficção"],
      fantasy: ["fantasy", "fantasia"],
      romance: ["romance"],
      mystery: ["mystery", "mystério", "detective"],
      horror: ["horror", "terror", "ghost"],
      science: ["science fiction", "sci-fi", "ficção científica"],
      business: ["business", "negócios", "economics"],
      manga: ["comics", "manga", "graphic novel"]
    };

    return (terms[category] || []).some((term) =>
      text.includes(term)
    );
  }

  function setActiveCategory(category) {
    state.selectedCategory = category;

    el.categoryChips?.querySelectorAll("[data-category]")
      .forEach((chip) => {
        chip.classList.toggle(
          "active",
          chip.dataset.category === category
        );
      });

    loadCatalog();
  }

  /* =========================================
     CARDS DE LIVROS
  ========================================= */

  function createBookCard(book) {
    return `
      <article class="book-card">
        <button
          class="book-card-open"
          type="button"
          data-book-id="${escapeHTML(book.googleId)}"
          aria-label="Ver detalhes de ${escapeHTML(book.title)}"
        >
          <img
            class="book-cover"
            src="${escapeHTML(getCover(book))}"
            alt="Capa de ${escapeHTML(book.title)}"
            loading="lazy"
            onerror="this.src='https://placehold.co/400x600/24212c/d5b477?text=BOOKVERSE'"
          >

          <div class="book-card-info">
            <h3>${escapeHTML(book.title)}</h3>
            <p>${escapeHTML(book.author)}</p>
            ${renderStars(book.rating)}
          </div>
        </button>
      </article>
    `;
  }

  function renderBooks(container, books) {
    if (!container) return;

    if (!books.length) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>Nenhum livro encontrado.</h3>
          <p>Tente outro título, autor ou gênero.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = books.map(createBookCard).join("");

    container.querySelectorAll("[data-book-id]")
      .forEach((button) => {
        button.addEventListener("click", () => {
          const book = books.find(
            (item) => item.googleId === button.dataset.bookId
          );

          if (book) showBookDetails(book);
        });
      });
  }

  /* =========================================
     PESQUISA E FILTROS
  ========================================= */

  async function loadCatalog() {
    const requestId = ++state.requestNumber;

    const query = state.searchQuery.trim();
    const category = state.selectedCategory;

    if (!query && category === "all") {
      state.books = [];
      renderBooks(el.bookGrid, []);
      if (el.resultsCount) el.resultsCount.textContent = "Pesquise para explorar o catálogo.";
      setStatus("Digite um título ou autor para começar.");
      return;
    }

    state.loading = true;
    setStatus("Procurando livros...");

    if (el.bookGrid) {
      el.bookGrid.innerHTML = `
        <p class="loading-state">Consultando o catálogo...</p>
      `;
    }

    try {
      let searchTerm = query;

      if (!searchTerm) {
        searchTerm = CATEGORY_SEARCH[category] || "subject:fiction";
      } else if (category !== "all") {
        const categoryTerm = CATEGORY_SEARCH[category];
        searchTerm += " " + categoryTerm;
      }

      const books = await googleBooksRequest(searchTerm, 40);

      if (requestId !== state.requestNumber) return;

      state.books = books;

      renderCatalogResults();

      state.loading = false;
    } catch (error) {
      if (requestId !== state.requestNumber) return;

      console.error(error);

      setStatus("Não foi possível carregar o catálogo.");

      if (el.bookGrid) {
        el.bookGrid.innerHTML = `
          <div class="empty-state">
            <h3>Não conseguimos carregar os livros.</h3>
            <p>Verifique sua conexão e tente novamente.</p>
          </div>
        `;
      }

      state.loading = false;
    }
  }

  function renderCatalogResults() {
    let filtered = [...state.books];

    if (state.selectedCategory !== "all") {
      filtered = filtered.filter((book) =>
        categoryMatches(book, state.selectedCategory)
      );
    }

    const query = state.searchQuery.toLowerCase().trim();

    if (query) {
      filtered = filtered.filter((book) => {
        const searchable = [
          book.title,
          book.author,
          ...(book.categories || [])
        ].join(" ").toLowerCase();

        return searchable.includes(query);
      });
    }

    if (state.sort === "title") {
      filtered.sort((a, b) =>
        a.title.localeCompare(b.title, "pt-BR")
      );
    }

    if (state.sort === "rating") {
      filtered.sort((a, b) => b.rating - a.rating);
    }

    renderBooks(el.bookGrid, filtered);

    if (el.resultsCount) {
      el.resultsCount.textContent =
        `${filtered.length} livro(s) encontrado(s)`;
    }

    setStatus(
      filtered.length
        ? "Catálogo atualizado."
        : "Nenhum resultado encontrado."
    );
  }

  let searchTimer = null;

  function handleSearchInput() {
    clearTimeout(searchTimer);

    state.searchQuery = el.searchInput?.value || "";

    searchTimer = setTimeout(() => {
      loadCatalog();
    }, 450);
  }

  function clearSearch() {
    if (el.searchInput) {
      el.searchInput.value = "";
    }

    state.searchQuery = "";
    state.selectedCategory = "all";

    el.categoryChips?.querySelectorAll("[data-category]")
      .forEach((chip) => {
        chip.classList.toggle(
          "active",
          chip.dataset.category === "all"
        );
      });

    state.books = [];
    renderBooks(el.bookGrid, []);

    if (el.resultsCount) {
      el.resultsCount.textContent = "Pesquise para explorar o catálogo.";
    }

    setStatus("Digite um título ou autor para começar.");
  }

  /* =========================================
     LIVROS EM DESTAQUE
  ========================================= */

  async function loadFeatured() {
    if (!el.featuredGrid) return;

    el.featuredGrid.innerHTML = `
      <p class="loading-state">Carregando destaques...</p>
    `;

    try {
      const books = await googleBooksRequest(
        "subject:fantasy",
        10
      );

      state.featured = books;

      renderBooks(el.featuredGrid, books.slice(0, 5));
    } catch (error) {
      console.error("BOOKVERSE Featured:", error);

      el.featuredGrid.innerHTML = `
        <div class="empty-state">
          Não foi possível carregar os destaques.
        </div>
      `;
    }
  }

  /* =========================================
     MODAL DE DETALHES
  ========================================= */

  function showBookDetails(book) {
    if (!el.bookDetails) return;

    const description = book.description
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    el.bookDetails.innerHTML = `
      <div class="book-detail-layout">
        <img
          class="book-detail-cover"
          src="${escapeHTML(getCover(book))}"
          alt="Capa de ${escapeHTML(book.title)}"
          onerror="this.src='https://placehold.co/400x600/24212c/d5b477?text=BOOKVERSE'"
        >

        <div class="book-detail-info">
          <span class="eyebrow">BOOKVERSE COLLECTION</span>

          <h2>${escapeHTML(book.title)}</h2>

          <p class="book-author">
            ${escapeHTML(book.author)}
          </p>

          ${renderStars(book.rating)}

          <div class="book-metadata">
            ${book.publisher
              ? `<p><strong>Editora:</strong> ${escapeHTML(book.publisher)}</p>`
              : ""}
            ${book.publishedDate
              ? `<p><strong>Publicação:</strong> ${escapeHTML(book.publishedDate)}</p>`
              : ""}
            ${book.pageCount
              ? `<p><strong>Páginas:</strong> ${book.pageCount}</p>`
              : ""}
          </div>

          <p class="book-description">
            ${escapeHTML(description || "Sinopse não disponível.")}
          </p>

          <div class="book-detail-actions">
            ${
              book.previewLink
                ? `<a
                    class="button button-primary"
                    href="${escapeHTML(book.previewLink)}"
                    target="_blank"
                    rel="noopener noreferrer"
                  >Ver prévia do livro</a>`
                : ""
            }

            ${
              book.infoLink
                ? `<a
                    class="button button-outline"
                    href="${escapeHTML(book.infoLink)}"
                    target="_blank"
                    rel="noopener noreferrer"
                  >Mais informações</a>`
                : ""
            }
          </div>
        </div>
      </div>
    `;

    openDialog(el.bookDialog);
  }

  /* =========================================
     EVENTOS
  ========================================= */

  function bindEvents() {
    el.themeToggle?.addEventListener("click", toggleTheme);

    el.mobileMenuToggle?.addEventListener(
      "click",
      toggleMobileMenu
    );

    el.mainNav?.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", closeMobileMenu);
    });

    el.loginOpen?.addEventListener("click", () => {
      openAuth("login");
    });

    el.signupOpen?.addEventListener("click", () => {
      openAuth("signup");
    });

    el.logoutBtn?.addEventListener("click", logout);

    el.authForm?.addEventListener("submit", handleAuth);

    el.switchAuth?.addEventListener("click", () => {
      openAuth(
        state.authMode === "login" ? "signup" : "login"
      );
    });

    el.forgotPassword?.addEventListener(
      "click",
      resetPassword
    );

    el.searchForm?.addEventListener("submit", (event) => {
      event.preventDefault();

      state.searchQuery = el.searchInput?.value || "";

      clearTimeout(searchTimer);
      loadCatalog();
    });

    el.searchInput?.addEventListener(
      "input",
      handleSearchInput
    );

    el.clearSearch?.addEventListener("click", clearSearch);

    el.categoryChips?.querySelectorAll("[data-category]")
      .forEach((chip) => {
        chip.addEventListener("click", () => {
          setActiveCategory(chip.dataset.category);
        });
      });

    el.sortBooks?.addEventListener("change", () => {
      state.sort = el.sortBooks.value;
      renderCatalogResults();
    });

    document.querySelectorAll("[data-close]").forEach((button) => {
      button.addEventListener("click", () => {
        const dialog = document.getElementById(
          button.dataset.close
        );

        closeDialog(dialog);
      });
    });

    [el.authDialog, el.bookDialog].forEach((dialog) => {
      dialog?.addEventListener("click", (event) => {
        if (event.target === dialog) {
          closeDialog(dialog);
        }
      });
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeMobileMenu();
      }
    });
  }

  /* =========================================
     INICIALIZAÇÃO
  ========================================= */

  async function initialize() {
    if (el.year) {
      el.year.textContent = new Date().getFullYear();
    }

    applyTheme(state.theme);

    initializeSupabase();

    bindEvents();

    if (state.supabase) {
      await refreshUser();

      state.supabase.auth.onAuthStateChange(
        (_event, session) => {
          state.user = session?.user || null;
          updateAccountUI();
        }
      );
    } else {
      updateAccountUI();
    }

    await loadFeatured();

    console.info("BOOKVERSE inicializado.");
  }

  initialize();

})();
