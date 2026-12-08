
(() => {
  "use strict";

  // ==========================================
  // BOOKVERSE
  // ==========================================

  const CONFIG = window.BOOKVERSE_CONFIG || {};
  const SUPABASE_URL = CONFIG.SUPABASE_URL;
  const SUPABASE_KEY = CONFIG.SUPABASE_ANON_KEY;

  if (!window.supabase || !SUPABASE_URL || !SUPABASE_KEY) {
    console.error("BOOKVERSE: configuração do Supabase não encontrada.");
    return;
  }

  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  const isLibraryPage = window.location.pathname
    .toLowerCase()
    .endsWith("biblioteca.html");

  let currentUser = null;
  let currentProfile = null;
  let authMode = "login";
  let selectedBook = null;
  let readerBook = null;
  let readerPages = [];
  let currentPage = 0;
  let searchTimer = null;

  const $ = (selector) => document.querySelector(selector);

  const elements = {
    userLabel: $("#userLabel"),
    loginOpen: $("#loginOpen"),
    signupOpen: $("#signupOpen"),
    logoutBtn: $("#logoutBtn"),

    authDialog: $("#authDialog"),
    authTitle: $("#authTitle"),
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
    categoryChips: $("#categoryChips"),
    bookGrid: $("#bookGrid"),
    featuredGrid: $("#featuredGrid"),
    catalogStatus: $("#catalogStatus"),

    bookDialog: $("#bookDialog"),
    bookDetails: $("#bookDetails"),

    readerDialog: $("#readerDialog"),
    readerTitle: $("#readerTitle"),
    readerModeLabel: $("#readerModeLabel"),
    scrollMode: $("#scrollMode"),
    pageMode: $("#pageMode"),
    readerContent: $("#readerContent"),
    pageControls: $("#pageControls"),
    prevPage: $("#prevPage"),
    nextPage: $("#nextPage"),
    pageCounter: $("#pageCounter"),

    libraryLoginNotice: $("#libraryLoginNotice"),
    libraryGrid: $("#libraryGrid"),

    toast: $("#toast"),
    year: $("#year")
  };

  // ==========================================
  // UTILIDADES
  // ==========================================

  function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function toast(message) {
    if (!elements.toast) {
      alert(message);
      return;
    }

    elements.toast.textContent = message;
    elements.toast.classList.add("show");

    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => {
      elements.toast.classList.remove("show");
    }, 3500);
  }

  function setMessage(message, error = false) {
    if (!elements.authMessage) return;

    elements.authMessage.textContent = message;
    elements.authMessage.style.color = error ? "#e69a8b" : "";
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

  function normalizeBook(book) {
    return {
      id: book.id || "",
      googleId: book.googleId || book.google_books_id || "",
      title: book.title || "Livro sem título",
      author: book.author || "Autor desconhecido",
      description: book.description || "Descrição não disponível.",
      cover: book.cover || book.cover_url || "",
      genre: book.genre || "",
      content: book.content || book.content_text || "",
      rightsStatus: book.rights_status || "",
      price: Number(book.price || 0),
      isFree: book.is_free === true
    };
  }

  function getCover(book) {
    return book.cover ||
      "https://placehold.co/400x600/21172b/b18ac0?text=BOOKVERSE";
  }

  // ==========================================
  // AUTENTICAÇÃO
  // ==========================================

  function setAuthMode(mode) {
    authMode = mode;

    const isSignup = mode === "signup";

    if (elements.authTitle) {
      elements.authTitle.textContent = isSignup
        ? "Criar conta"
        : "Entrar na BOOKVERSE";
    }

    if (elements.authSubmit) {
      elements.authSubmit.textContent = isSignup
        ? "Criar minha conta"
        : "Entrar";
    }

    if (elements.nameField) {
      elements.nameField.hidden = !isSignup;
    }

    if (elements.password) {
      elements.password.autocomplete = isSignup
        ? "new-password"
        : "current-password";
    }

    if (elements.switchAuth) {
      elements.switchAuth.textContent = isSignup
        ? "Já tenho uma conta. Entrar"
        : "Ainda não tenho conta. Criar conta";
    }

    if (elements.forgotPassword) {
      elements.forgotPassword.hidden = isSignup;
    }

    setMessage("");
  }

  function openAuth(mode = "login") {
    setAuthMode(mode);
    openDialog(elements.authDialog);
  }

  async function loadProfile() {
    if (!currentUser) {
      currentProfile = null;
      return;
    }

    const { data, error } = await db
      .from("profiles")
      .select("display_name")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (error) {
      console.warn("BOOKVERSE: não foi possível carregar o perfil.", error);
      return;
    }

    currentProfile = data;
  }

  function updateAccountUI() {
    const loggedIn = Boolean(currentUser);

    if (elements.userLabel) {
      elements.userLabel.textContent = loggedIn
        ? currentProfile?.display_name || currentUser.email
        : "Visitante";
    }

    if (elements.loginOpen) {
      elements.loginOpen.hidden = loggedIn;
    }

    if (elements.signupOpen) {
      elements.signupOpen.hidden = loggedIn;
    }

    if (elements.logoutBtn) {
      elements.logoutBtn.hidden = !loggedIn;
    }

    if (isLibraryPage) {
      updateLibraryAccess();
    }
  }

  function updateLibraryAccess() {
    if (!elements.libraryLoginNotice || !elements.libraryGrid) return;

    elements.libraryLoginNotice.hidden = Boolean(currentUser);
    elements.libraryGrid.hidden = !currentUser;
  }

  async function handleAuth(event) {
    event.preventDefault();

    const email = elements.email?.value.trim();
    const password = elements.password?.value;
    const displayName = elements.displayName?.value.trim();

    if (!email || !password) {
      setMessage("Preencha seu email e sua senha.", true);
      return;
    }

    if (password.length < 8) {
      setMessage("A senha precisa ter pelo menos 8 caracteres.", true);
      return;
    }

    if (authMode === "signup" && !displayName) {
      setMessage("Digite seu nome.", true);
      return;
    }

    if (elements.authSubmit) {
      elements.authSubmit.disabled = true;
      elements.authSubmit.textContent = "Aguarde...";
    }

    try {
      if (authMode === "signup") {
        const redirectURL = new URL("index.html", window.location.href).href;

        const { data, error } = await db.auth.signUp({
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

        if (data.user && data.session) {
          await db.from("profiles").upsert({
            id: data.user.id,
            display_name: displayName
          });

          toast("Conta criada com sucesso!");
          closeDialog(elements.authDialog);
          await refreshUser();
        } else {
          setMessage(
            "Cadastro realizado! Verifique seu email, inclusive a pasta de spam."
          );
        }
      } else {
        const { error } = await db.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;

        closeDialog(elements.authDialog);
        toast("Login realizado!");
        await refreshUser();
      }
    } catch (error) {
      console.error(error);
      setMessage(error.message || "Não foi possível realizar a operação.", true);
    } finally {
      if (elements.authSubmit) {
        elements.authSubmit.disabled = false;
        elements.authSubmit.textContent =
          authMode === "signup" ? "Criar minha conta" : "Entrar";
      }
    }
  }

  async function resetPassword() {
    const email = elements.email?.value.trim();

    if (!email) {
      setMessage("Digite seu email primeiro.", true);
      return;
    }

    try {
      const redirectURL = new URL("index.html", window.location.href).href;

      const { error } = await db.auth.resetPasswordForEmail(email, {
        redirectTo: redirectURL
      });

      if (error) throw error;

      setMessage(
        "Se o email estiver cadastrado, você receberá as instruções. Verifique também o spam."
      );
    } catch (error) {
      setMessage(error.message || "Erro ao solicitar recuperação.", true);
    }
  }

  async function logout() {
    const { error } = await db.auth.signOut();

    if (error) {
      toast("Não foi possível sair da conta.");
      return;
    }

    currentUser = null;
    currentProfile = null;

    if (isLibraryPage) {
      window.location.href = "index.html";
      return;
    }

    updateAccountUI();
    toast("Você saiu da sua conta.");
  }

  async function refreshUser() {
    const { data } = await db.auth.getUser();

    currentUser = data?.user || null;

    await loadProfile();
    updateAccountUI();

    if (isLibraryPage && currentUser) {
      await loadLibrary();
    }
  }

  // ==========================================
  // GOOGLE BOOKS
  // ==========================================

  function googleBookToObject(item) {
    const info = item.volumeInfo || {};

    let cover = info.imageLinks?.thumbnail || "";

    if (cover) {
      cover = cover.replace("http://", "https://");
      cover = cover.replace("&edge=curl", "");
    }

    return normalizeBook({
      googleId: item.id,
      title: info.title,
      author: info.authors?.join(", "),
      description: info.description,
      cover,
      genre: info.categories?.[0] || ""
    });
  }

  async function searchGoogleBooks(query, maxResults = 20) {
    const apiKey = CONFIG.GOOGLE_BOOKS_API_KEY || "";

    let url =
      "https://www.googleapis.com/books/v1/volumes?q=" +
      encodeURIComponent(query) +
      "&maxResults=" + maxResults +
      "&printType=books";

    if (apiKey) {
      url += "&key=" + encodeURIComponent(apiKey);
    }

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error("Não foi possível consultar o catálogo.");
    }

    const data = await response.json();

    return (data.items || []).map(googleBookToObject);
  }

  function bookCard(book, options = {}) {
    const cover = getCover(book);

    return `
      <article class="book-card">
        <button
          class="book-card-open"
          type="button"
          data-book="${escapeHTML(book.id || book.googleId)}"
          aria-label="Ver ${escapeHTML(book.title)}"
        >
          <img
            class="book-cover"
            src="${escapeHTML(cover)}"
            alt="Capa de ${escapeHTML(book.title)}"
            loading="lazy"
          >
          <div class="book-card-info">
            <h3>${escapeHTML(book.title)}</h3>
            <p>${escapeHTML(book.author)}</p>
          </div>
        </button>

        ${options.library ? `
          <button
            class="book-remove"
            type="button"
            data-remove="${escapeHTML(book.id)}"
          >
            Remover da biblioteca
          </button>
        ` : ""}
      </article>
    `;
  }

  function renderBooks(container, books, options = {}) {
    if (!container) return;

    if (!books.length) {
      container.innerHTML = `
        <p class="empty-state">
          Nenhum livro encontrado.
        </p>
      `;
      return;
    }

    container.innerHTML = books
      .map((book) => bookCard(book, options))
      .join("");

    container.querySelectorAll("[data-book]").forEach((button) => {
      button.addEventListener("click", () => {
        const id = button.dataset.book;
        const book = books.find(
          (item) => String(item.id || item.googleId) === String(id)
        );

        if (book) showBook(book);
      });
    });

    container.querySelectorAll("[data-remove]").forEach((button) => {
      button.addEventListener("click", () => {
        removeFromLibrary(button.dataset.remove);
      });
    });
  }

  async function performSearch(query) {
    if (!elements.bookGrid || !query.trim()) return;

    if (elements.catalogStatus) {
      elements.catalogStatus.textContent = "Procurando livros...";
    }

    elements.bookGrid.innerHTML = "";

    try {
      const books = await searchGoogleBooks(query);

      renderBooks(elements.bookGrid, books);

      if (elements.catalogStatus) {
        elements.catalogStatus.textContent =
          books.length + " resultado(s) encontrado(s).";
      }
    } catch (error) {
      console.error(error);

      if (elements.catalogStatus) {
        elements.catalogStatus.textContent =
          "Não foi possível carregar os livros. Tente novamente.";
      }
    }
  }

  async function loadFeatured() {
    if (!elements.featuredGrid) return;

    try {
      const books = await searchGoogleBooks("fantasy fiction", 8);
      renderBooks(elements.featuredGrid, books);
    } catch (error) {
      console.error("BOOKVERSE featured:", error);
      elements.featuredGrid.innerHTML =
        "<p>Não foi possível carregar os destaques.</p>";
    }
  }

  // ==========================================
  // DETALHES DO LIVRO
  // ==========================================

  async function findBookInDatabase(googleId) {
    if (!googleId) return null;

    const { data, error } = await db
      .from("books")
      .select("*")
      .eq("google_books_id", googleId)
      .maybeSingle();

    if (error) {
      console.error(error);
      return null;
    }

    return data;
  }

  async function showBook(book) {
    selectedBook = normalizeBook(book);

    if (!elements.bookDetails) return;

    const savedBook = selectedBook.googleId
      ? await findBookInDatabase(selectedBook.googleId)
      : null;

    const isAvailable = Boolean(
      savedBook &&
      ["public_domain", "licensed"].includes(savedBook.rights_status) &&
      savedBook.is_free === true &&
      Number(savedBook.price || 0) === 0
    );

    elements.bookDetails.innerHTML = `
      <div class="book-detail-layout">
        <img
          class="book-detail-cover"
          src="${escapeHTML(getCover(selectedBook))}"
          alt="Capa de ${escapeHTML(selectedBook.title)}"
        >

        <div class="book-detail-info">
          <p class="eyebrow">BOOKVERSE COLLECTION</p>
          <h2>${escapeHTML(selectedBook.title)}</h2>
          <p class="book-author">${escapeHTML(selectedBook.author)}</p>

          <p class="book-description">
            ${escapeHTML(selectedBook.description)}
          </p>

          <p class="book-availability">
            ${
              isAvailable
                ? "Disponível para adicionar à sua biblioteca."
                : "Este livro ainda não está disponível na coleção digital."
            }
          </p>

          ${
            isAvailable
              ? `<button class="primary-button" id="addToLibrary">
                  Adicionar à minha biblioteca
                </button>`
              : ""
          }
        </div>
      </div>
    `;

    const addButton = $("#addToLibrary");

    if (addButton) {
      addButton.addEventListener("click", () => {
        addToLibrary(savedBook);
      });
    }

    openDialog(elements.bookDialog);
  }

  // ==========================================
  // ADICIONAR À BIBLIOTECA
  // ==========================================

  async function addToLibrary(book) {
    if (!currentUser) {
      closeDialog(elements.bookDialog);
      openAuth("login");
      toast("Entre na sua conta para salvar livros.");
      return;
    }

    if (!book?.id) {
      toast("Livro não encontrado no catálogo.");
      return;
    }

    if (
      !["public_domain", "licensed"].includes(book.rights_status) ||
      book.is_free !== true ||
      Number(book.price || 0) > 0
    ) {
      toast("Este livro ainda não está liberado para acesso gratuito.");
      return;
    }

    try {
      const { error } = await db
        .from("library_access")
        .upsert({
          user_id: currentUser.id,
          book_id: book.id,
          access_type: "free"
        }, {
          onConflict: "user_id,book_id"
        });

      if (error) throw error;

      toast("Livro adicionado à sua biblioteca!");

      closeDialog(elements.bookDialog);

      if (isLibraryPage) {
        await loadLibrary();
      }
    } catch (error) {
      console.error(error);
      toast("Não foi possível adicionar o livro. Tente novamente.");
    }
  }

  // ==========================================
  // BIBLIOTECA
  // ==========================================

  async function loadLibrary() {
    if (!elements.libraryGrid) return;

    if (!currentUser) {
      updateLibraryAccess();
      return;
    }

    elements.libraryGrid.innerHTML =
      "<p>Carregando sua biblioteca...</p>";

    try {
      const { data, error } = await db
        .from("library_books")
        .select("*")
        .order("title", { ascending: true });

      if (error) throw error;

      const books = (data || []).map((row) => normalizeBook({
        id: row.id,
        title: row.title,
        author: row.author,
        description: row.description,
        cover_url: row.cover_url,
        genre: row.genre,
        content_text: row.content_text
      }));

      renderBooks(elements.libraryGrid, books, {
        library: true
      });

      if (!books.length) {
        elements.libraryGrid.innerHTML = `
          <div class="empty-state">
            <h3>Sua biblioteca está esperando por você.</h3>
            <p>Explore o catálogo e adicione livros disponíveis.</p>
            <a href="index.html#explorar">Explorar livros</a>
          </div>
        `;
      }
    } catch (error) {
      console.error("BOOKVERSE library:", error);

      elements.libraryGrid.innerHTML = `
        <p class="empty-state">
          Não foi possível carregar sua biblioteca.
          Tente novamente mais tarde.
        </p>
      `;
    }
  }

  async function removeFromLibrary(bookId) {
    if (!currentUser || !bookId) return;

    const confirmed = confirm(
      "Deseja remover este livro da sua biblioteca?"
    );

    if (!confirmed) return;

    try {
      const { error } = await db
        .from("library_access")
        .delete()
        .eq("user_id", currentUser.id)
        .eq("book_id", bookId);

      if (error) throw error;

      toast("Livro removido da biblioteca.");
      await loadLibrary();
    } catch (error) {
      console.error(error);
      toast("Não foi possível remover o livro.");
    }
  }

  // ==========================================
  // LEITOR DIGITAL
  // ==========================================

  function splitIntoPages(content) {
    const paragraphs = String(content || "")
      .split(/\n+/)
      .map((part) => part.trim())
      .filter(Boolean);

    if (!paragraphs.length) {
      return [
        "O conteúdo deste livro ainda não foi disponibilizado."
      ];
    }

    const pages = [];
    let page = "";

    for (const paragraph of paragraphs) {
      const next = page
        ? page + "\n\n" + paragraph
        : paragraph;

      if (next.length > 1800 && page) {
        pages.push(page);
        page = paragraph;
      } else {
        page = next;
      }
    }

    if (page) pages.push(page);

    return pages;
  }

  async function saveReadingProgress() {
    if (!currentUser || !readerBook?.id) return;

    try {
      await db
        .from("reading_progress")
        .upsert({
          user_id: currentUser.id,
          book_id: readerBook.id,
          reading_mode: readerMode,
          current_page: currentPage + 1,
          scroll_position: elements.readerContent?.scrollTop || 0,
          updated_at: new Date().toISOString()
        }, {
          onConflict: "user_id,book_id"
        });
    } catch (error) {
      console.warn("BOOKVERSE: progresso não salvo.", error);
    }
  }

  let readerMode = "scroll";

  function renderReaderPage() {
    if (!elements.readerContent) return;

    const content = readerPages[currentPage] || "";

    elements.readerContent.innerHTML = `
      <div class="reader-page">
        ${content
          .split(/\n\n+/)
          .map((paragraph) =>
            `<p>${escapeHTML(paragraph).replace(/\n/g, "<br>")}</p>`
          )
          .join("")}
      </div>
    `;

    if (elements.pageCounter) {
      elements.pageCounter.textContent =
        `${currentPage + 1} / ${readerPages.length}`;
    }

    if (elements.prevPage) {
      elements.prevPage.disabled = currentPage <= 0;
    }

    if (elements.nextPage) {
      elements.nextPage.disabled =
        currentPage >= readerPages.length - 1;
    }
  }

  async function openReader(book) {
    if (!currentUser) {
      openAuth("login");
      return;
    }

    const databaseBook = book.id
      ? book
      : await findBookInDatabase(book.googleId);

    if (!databaseBook?.id) {
      toast("Este livro não possui conteúdo disponível.");
      return;
    }

    const { data: access, error: accessError } = await db
      .from("library_access")
      .select("book_id")
      .eq("user_id", currentUser.id)
      .eq("book_id", databaseBook.id)
      .maybeSingle();

    if (accessError || !access) {
      toast("Este livro não está na sua biblioteca.");
      return;
    }

    const content = databaseBook.content_text || "";

    if (!content.trim()) {
      toast("O conteúdo digital deste livro ainda não foi disponibilizado.");
      return;
    }

    readerBook = normalizeBook(databaseBook);
    readerPages = splitIntoPages(content);
    currentPage = 0;

    if (elements.readerTitle) {
      elements.readerTitle.textContent = readerBook.title;
    }

    const { data: progress } = await db
      .from("reading_progress")
      .select("*")
      .eq("user_id", currentUser.id)
      .eq("book_id", databaseBook.id)
      .maybeSingle();

    if (progress) {
      currentPage = Math.min(
        Math.max(Number(progress.current_page || 1) - 1, 0),
        readerPages.length - 1
      );

      readerMode = progress.reading_mode || "scroll";
    }

    setReaderMode(readerMode);
    renderReaderPage();

    openDialog(elements.readerDialog);
  }

  function setReaderMode(mode) {
    readerMode = mode;

    const isPages = mode === "pages";

    if (elements.readerModeLabel) {
      elements.readerModeLabel.textContent =
        isPages ? "Modo páginas" : "Modo rolagem";
    }

    if (elements.pageControls) {
      elements.pageControls.hidden = !isPages;
    }

    if (elements.scrollMode) {
      elements.scrollMode.classList.toggle("active", !isPages);
    }

    if (elements.pageMode) {
      elements.pageMode.classList.toggle("active", isPages);
    }

    if (elements.readerContent) {
      elements.readerContent.classList.toggle("scroll-mode", !isPages);
      elements.readerContent.classList.toggle("page-mode", isPages);
    }

    if (isPages) {
      renderReaderPage();
    } else if (elements.readerContent) {
      elements.readerContent.innerHTML = readerPages
        .map((page) => `
          <section class="reader-page">
            ${page
              .split(/\n\n+/)
              .map((paragraph) =>
                `<p>${escapeHTML(paragraph).replace(/\n/g, "<br>")}</p>`
              )
              .join("")}
          </section>
        `)
        .join("");
    }

    saveReadingProgress();
  }

  // ==========================================
  // EVENTOS
  // ==========================================

  elements.loginOpen?.addEventListener("click", () => {
    openAuth("login");
  });

  elements.signupOpen?.addEventListener("click", () => {
    openAuth("signup");
  });

  elements.logoutBtn?.addEventListener("click", logout);

  elements.switchAuth?.addEventListener("click", () => {
    setAuthMode(authMode === "login" ? "signup" : "login");
  });

  elements.authForm?.addEventListener("submit", handleAuth);

  elements.forgotPassword?.addEventListener("click", resetPassword);

  elements.searchForm?.addEventListener("submit", (event) => {
    event.preventDefault();

    const query = elements.searchInput?.value.trim();

    if (query) performSearch(query);
  });

  elements.searchInput?.addEventListener("input", () => {
    clearTimeout(searchTimer);

    const query = elements.searchInput.value.trim();

    if (query.length < 3) return;

    searchTimer = setTimeout(() => {
      performSearch(query);
    }, 600);
  });

  elements.categoryChips?.querySelectorAll("[data-category]")
    .forEach((chip) => {
      chip.addEventListener("click", () => {
        const category = chip.dataset.category;

        if (elements.searchInput) {
          elements.searchInput.value = category;
        }

        performSearch(category);
      });
    });

  elements.scrollMode?.addEventListener("click", () => {
    setReaderMode("scroll");
  });

  elements.pageMode?.addEventListener("click", () => {
    setReaderMode("pages");
  });

  elements.prevPage?.addEventListener("click", () => {
    if (currentPage > 0) {
      currentPage--;
      renderReaderPage();
      saveReadingProgress();
    }
  });

  elements.nextPage?.addEventListener("click", () => {
    if (currentPage < readerPages.length - 1) {
      currentPage++;
      renderReaderPage();
      saveReadingProgress();
    }
  });

  elements.readerContent?.addEventListener("scroll", () => {
    if (readerMode === "scroll") {
      clearTimeout(elements.readerContent.scrollTimer);

      elements.readerContent.scrollTimer = setTimeout(
        saveReadingProgress,
        1000
      );
    }
  });

  elements.bookDetails?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-open-reader]");

    if (button && selectedBook) {
      openReader(selectedBook);
    }
  });

  // ==========================================
  // EFEITOS VISUAIS
  // ==========================================

  function startParticles() {
    const canvas = $("#particles");

    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let particles = [];

    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = window.innerWidth * ratio;
      canvas.height = window.innerHeight * ratio;

      canvas.style.width = window.innerWidth + "px";
      canvas.style.height = window.innerHeight + "px";

      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

      particles = Array.from({ length: 55 }, () => ({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        radius: Math.random() * 1.5 + 0.3,
        speed: Math.random() * 0.25 + 0.05,
        alpha: Math.random() * 0.5 + 0.15
      }));
    }

    function animate() {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      particles.forEach((particle) => {
        particle.y -= particle.speed;

        if (particle.y < -5) {
          particle.y = window.innerHeight + 5;
          particle.x = Math.random() * window.innerWidth;
        }

        ctx.beginPath();
        ctx.arc(
          particle.x,
          particle.y,
          particle.radius,
          0,
          Math.PI * 2
        );

        ctx.fillStyle = `rgba(177,138,192,${particle.alpha})`;
        ctx.fill();
      });

      requestAnimationFrame(animate);
    }

    resize();
    window.addEventListener("resize", resize);
    animate();
  }

  // ==========================================
  // INICIALIZAÇÃO
  // ==========================================

  async function initialize() {
    if (elements.year) {
      elements.year.textContent = new Date().getFullYear();
    }

    startParticles();

    await refreshUser();

    db.auth.onAuthStateChange(async (_event, session) => {
      currentUser = session?.user || null;

      await loadProfile();
      updateAccountUI();

      if (isLibraryPage && currentUser) {
        await loadLibrary();
      }
    });

    if (isLibraryPage) {
      if (currentUser) {
        await loadLibrary();
      }

      return;
    }

    await loadFeatured();
  }

  initialize();

})();
