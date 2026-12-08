
(() => {
  "use strict";

  const config = window.BOOKVERSE_CONFIG || {};
  const SUPABASE_URL = config.SUPABASE_URL;
  const SUPABASE_ANON_KEY = config.SUPABASE_ANON_KEY;
  const GOOGLE_BOOKS_API_KEY = config.GOOGLE_BOOKS_API_KEY || "";

  const $ = (id) => document.getElementById(id);

  const isLibraryPage = window.location.pathname.endsWith("biblioteca.html");

  let supabaseClient = null;
  let currentUser = null;
  let currentBook = null;
  let authMode = "login";
  let readerPages = [];
  let readerPage = 0;
  let readerMode = "scroll";
  let toastTimeout = null;

  const bookCache = new Map();

  function toast(message) {
    const element = $("toast");
    if (!element) return;

    element.textContent = message;
    element.classList.add("show");

    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      element.classList.remove("show");
    }, 3500);
  }

  function setStatus(message) {
    const element = $("catalogStatus");
    if (element) element.textContent = message;
  }

  function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[character]);
  }

  function openDialog(id) {
    const dialog = $(id);
    if (!dialog) return;

    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }

  function closeDialog(id) {
    const dialog = $(id);
    if (!dialog) return;

    if (typeof dialog.close === "function" && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  }

  function initializeSupabase() {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      console.error("BOOKVERSE: configuração do Supabase não encontrada.");
      toast("A configuração do Supabase não foi encontrada.");
      return;
    }

    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      console.error("BOOKVERSE: biblioteca do Supabase não carregou.");
      toast("Não foi possível carregar o sistema de contas.");
      return;
    }

    supabaseClient = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY
    );
  }

  function setAuthMode(mode) {
    authMode = mode;

    const title = $("authTitle");
    const submit = $("authSubmit");
    const nameField = $("nameField");
    const switchButton = $("switchAuth");
    const message = $("authMessage");

    if (message) message.textContent = "";

    if (mode === "signup") {
      if (title) title.textContent = "Criar sua conta";
      if (submit) submit.textContent = "Criar conta";
      if (nameField) nameField.classList.remove("hidden");
      if (switchButton) switchButton.textContent = "Já tenho uma conta. Entrar";
    } else {
      if (title) title.textContent = "Entrar no BOOKVERSE";
      if (submit) submit.textContent = "Entrar";
      if (nameField) nameField.classList.add("hidden");
      if (switchButton) switchButton.textContent = "Ainda não tenho uma conta";
    }
  }

  function showAuthMessage(message, isError = false) {
    const element = $("authMessage");
    if (!element) return;

    element.textContent = message;
    element.style.color = isError ? "#e7a18c" : "#f0d49b";
  }

  async function handleAuth(event) {
    event.preventDefault();

    if (!supabaseClient) {
      showAuthMessage("O sistema de contas não está disponível.", true);
      return;
    }

    const email = $("email")?.value.trim();
    const password = $("password")?.value;
    const displayName = $("displayName")?.value.trim();

    if (!email || !password) {
      showAuthMessage("Preencha o email e a senha.", true);
      return;
    }

    if (authMode === "signup" && password.length < 8) {
      showAuthMessage("A senha precisa ter pelo menos 8 caracteres.", true);
      return;
    }

    const submit = $("authSubmit");

    if (submit) {
      submit.disabled = true;
      submit.textContent = "Aguarde...";
    }

    try {
      if (authMode === "signup") {
        const redirectURL = new URL("index.html", window.location.href).href;

        const { data, error } = await supabaseClient.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: redirectURL,
            data: {
              display_name: displayName || email.split("@")[0]
            }
          }
        });

        if (error) throw error;

        if (data.session) {
          currentUser = data.user;
          updateAccountUI();
          closeDialog("authDialog");
          toast("Conta criada com sucesso!");

          if (isLibraryPage) {
            await loadLibrary();
          }
        } else {
          showAuthMessage(
            "Cadastro realizado! Confirme seu email para ativar sua conta. Confira também o spam."
          );
        }
      } else {
        const { data, error } = await supabaseClient.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;

        currentUser = data.user;
        updateAccountUI();
        closeDialog("authDialog");
        toast("Login realizado com sucesso!");

        if (isLibraryPage) {
          await loadLibrary();
        }
      }
    } catch (error) {
      console.error("Erro de autenticação:", error);
      showAuthMessage(
        error.message || "Não foi possível concluir a operação.",
        true
      );
    } finally {
      if (submit) {
        submit.disabled = false;
        submit.textContent = authMode === "signup" ? "Criar conta" : "Entrar";
      }
    }
  }

  async function recoverPassword() {
    if (!supabaseClient) return;

    const email = $("email")?.value.trim();

    if (!email) {
      showAuthMessage("Digite seu email primeiro.", true);
      return;
    }

    try {
      const redirectURL = new URL("index.html", window.location.href).href;

      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: redirectURL
      });

      if (error) throw error;

      showAuthMessage(
        "Se o email estiver cadastrado, você receberá as instruções. Confira o spam também."
      );
    } catch (error) {
      console.error("Erro ao recuperar senha:", error);
      showAuthMessage(error.message || "Não foi possível enviar o email.", true);
    }
  }

  async function logout() {
    if (!supabaseClient) return;

    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      console.error(error);
      toast("Não foi possível sair da conta.");
      return;
    }

    currentUser = null;
    updateAccountUI();

    if (isLibraryPage) {
      window.location.replace("index.html");
      return;
    }

    renderLibrary([]);
    toast("Você saiu da sua conta.");
  }

  function updateAccountUI() {
    const label = $("userLabel");
    const loginButton = $("loginOpen");
    const signupButton = $("signupOpen");
    const logoutButton = $("logoutBtn");

    if (currentUser) {
      const displayName =
        currentUser.user_metadata?.display_name ||
        currentUser.email?.split("@")[0] ||
        "Leitor";

      if (label) label.textContent = `Olá, ${displayName}`;
      if (loginButton) loginButton.classList.add("hidden");
      if (signupButton) signupButton.classList.add("hidden");
      if (logoutButton) logoutButton.classList.remove("hidden");
    } else {
      if (label) label.textContent = "";
      if (loginButton) loginButton.classList.remove("hidden");
      if (signupButton) signupButton.classList.remove("hidden");
      if (logoutButton) logoutButton.classList.add("hidden");
    }
  }

  function normalizeBook(item) {
    const info = item.volumeInfo || {};
    const imageLinks = info.imageLinks || {};

    const book = {
      id: item.id,
      title: info.title || "Livro sem título",
      author: (info.authors || ["Autor desconhecido"]).join(", "),
      description: info.description || "Descrição não disponível.",
      cover: imageLinks.thumbnail || imageLinks.smallThumbnail || "",
      published: info.publishedDate || "",
      publisher: info.publisher || "",
      pageCount: info.pageCount || 0,
      categories: info.categories || [],
      previewLink: info.previewLink || "",
      infoLink: info.infoLink || "",
      content: "",
      source: "google"
    };

    bookCache.set(book.id, book);
    return book;
  }

  async function searchBooks(query, maxResults = 20) {
    const parameters = new URLSearchParams({
      q: query,
      maxResults: String(maxResults),
      printType: "books",
      orderBy: "relevance"
    });

    if (GOOGLE_BOOKS_API_KEY) {
      parameters.set("key", GOOGLE_BOOKS_API_KEY);
    }

    const response = await fetch(
      `https://www.googleapis.com/books/v1/volumes?${parameters}`
    );

    if (!response.ok) {
      throw new Error("Não foi possível consultar o catálogo.");
    }

    const data = await response.json();
    return (data.items || []).map(normalizeBook);
  }

  function createBookCard(book) {
    const card = document.createElement("article");
    card.className = "book-card";
    card.tabIndex = 0;

    const cover = book.cover
      ? `<img src="${escapeHTML(book.cover.replace("http://", "https://"))}" alt="Capa de ${escapeHTML(book.title)}" loading="lazy">`
      : `<div class="cover-placeholder">${escapeHTML(book.title)}</div>`;

    card.innerHTML = `
      <div class="cover-wrap">${cover}</div>
      <h3>${escapeHTML(book.title)}</h3>
      <p>${escapeHTML(book.author)}</p>
    `;

    card.addEventListener("click", () => showBook(book));

    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        showBook(book);
      }
    });

    return card;
  }

  function renderBooks(gridId, books, emptyMessage = "Nenhum livro encontrado.") {
    const grid = $(gridId);
    if (!grid) return;

    grid.replaceChildren();

    if (!books || books.length === 0) {
      const message = document.createElement("p");
      message.className = "empty-message";
      message.textContent = emptyMessage;
      grid.appendChild(message);
      return;
    }

    books.forEach((book) => {
      grid.appendChild(createBookCard(book));
    });
  }

  async function searchAndRender(query, gridId = "bookGrid") {
    if (!query.trim()) {
      setStatus("Digite o nome de um livro, autor ou assunto.");
      return;
    }

    setStatus("Procurando livros no catálogo...");

    const grid = $(gridId);
    if (grid) grid.innerHTML = "";

    try {
      const books = await searchBooks(query);
      renderBooks(gridId, books);

      setStatus(
        books.length
          ? `${books.length} livro(s) encontrado(s).`
          : "Nenhum resultado encontrado. Tente outra pesquisa."
      );
    } catch (error) {
      console.error(error);
      setStatus("Não foi possível carregar os livros. Tente novamente.");
    }
  }

  async function loadFeatured() {
    if (!$("featuredGrid")) return;

    try {
      const books = await searchBooks("fantasy fiction classics", 8);
      renderBooks("featuredGrid", books, "Os destaques aparecerão aqui.");
    } catch (error) {
      console.error("Erro ao carregar destaques:", error);
      renderBooks("featuredGrid", [], "Não foi possível carregar os destaques.");
    }
  }

  function showBook(book) {
    currentBook = book;

    const details = $("bookDetails");
    if (!details) return;

    const cover = book.cover
      ? `<img src="${escapeHTML(book.cover.replace("http://", "https://"))}" alt="Capa do livro">`
      : `<div class="cover-placeholder">${escapeHTML(book.title)}</div>`;

    details.innerHTML = `
      <div class="detail-layout">
        <div>${cover}</div>
        <div>
          <h3>${escapeHTML(book.title)}</h3>
          <p><strong>Autor:</strong> ${escapeHTML(book.author)}</p>
          ${book.publisher ? `<p><strong>Editora:</strong> ${escapeHTML(book.publisher)}</p>` : ""}
          ${book.published ? `<p><strong>Publicação:</strong> ${escapeHTML(book.published)}</p>` : ""}
          ${book.pageCount ? `<p><strong>Páginas:</strong> ${book.pageCount}</p>` : ""}
          <p>${escapeHTML(book.description).slice(0, 1100)}</p>
          <div class="detail-actions">
            <button class="btn btn-gold" id="readBook" type="button">Abrir prévia</button>
            ${book.infoLink ? `<a class="btn btn-outline" href="${escapeHTML(book.infoLink)}" target="_blank" rel="noopener">Ver no Google Books</a>` : ""}
          </div>
          <p class="fine-print">A prévia depende da disponibilidade do Google Books. Nem todos os livros possuem texto integral gratuito.</p>
        </div>
      </div>
    `;

    $("readBook")?.addEventListener("click", () => openReader(book));
    openDialog("bookDialog");
  }

  function renderLibrary(books) {
    const notice = $("libraryLoginNotice");

    if (!currentUser) {
      if (notice) {
        notice.textContent = "Entre na sua conta para acessar sua biblioteca pessoal.";
        notice.classList.remove("hidden");
      }

      renderBooks("libraryGrid", [], "Entre na sua conta para ver seus livros.");
      return;
    }

    if (notice) notice.classList.add("hidden");

    renderBooks(
      "libraryGrid",
      books,
      "Sua biblioteca ainda está vazia. Explore o catálogo para descobrir livros."
    );
  }

  async function loadLibrary() {
    if (!currentUser || !supabaseClient) {
      renderLibrary([]);
      return;
    }

    try {
      const { data, error } = await supabaseClient
        .from("library_books")
        .select("*")
        .eq("user_id", currentUser.id);

      if (error) throw error;

      const books = (data || []).map((row) => ({
        id: row.google_book_id || row.book_id || row.id,
        title: row.title || "Livro da biblioteca",
        author: row.author || "Autor desconhecido",
        description: row.description || "",
        cover: row.cover_url || row.cover || "",
        content: row.content_text || "",
        source: "library",
        raw: row
      }));

      renderLibrary(books);
    } catch (error) {
      console.error("Não foi possível carregar a biblioteca:", error);
      renderBooks("libraryGrid", [], "Não foi possível carregar sua biblioteca.");
      toast("Verifique a configuração da tabela library_books.");
    }
  }

  function splitIntoPages(text, maxCharacters = 1800) {
    const paragraphs = String(text || "")
      .split(/\n\s*\n/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean);

    const pages = [];
    let page = "";

    paragraphs.forEach((paragraph) => {
      if ((page + "\n\n" + paragraph).length > maxCharacters && page) {
        pages.push(page);
        page = paragraph;
      } else {
        page += (page ? "\n\n" : "") + paragraph;
      }
    });

    if (page) pages.push(page);

    return pages.length ? pages : ["Este livro ainda não possui texto disponível."];
  }

  async function openReader(book) {
    currentBook = book;

    const title = $("readerTitle");
    const content = $("readerContent");

    if (title) title.textContent = book.title;
    if (content) content.textContent = "Carregando prévia...";

    closeDialog("bookDialog");
    openDialog("readerDialog");

    let text = book.content || "";

    if (!text && book.id && book.source === "google") {
      try {
        const parameters = new URLSearchParams();

        if (GOOGLE_BOOKS_API_KEY) {
          parameters.set("key", GOOGLE_BOOKS_API_KEY);
        }

        const suffix = parameters.toString() ? `?${parameters}` : "";

        const response = await fetch(
          `https://www.googleapis.com/books/v1/volumes/${encodeURIComponent(book.id)}${suffix}`
        );

        if (response.ok) {
          const data = await response.json();
          text =
            data.volumeInfo?.description ||
            data.searchInfo?.textSnippet ||
            "";
        }
      } catch (error) {
        console.error("Erro ao buscar prévia:", error);
      }
    }

    if (!text) {
      text =
        "A prévia deste livro não está disponível neste momento.\n\n" +
        "Consulte a página do livro no Google Books para verificar se existe uma amostra autorizada.";
    }

    readerPages = splitIntoPages(text);
    readerPage = 0;
    renderReader();
  }

  function renderReader() {
    const content = $("readerContent");
    const controls = $("pageControls");
    const counter = $("pageCounter");

    if (!content) return;

    if (readerMode === "page") {
      content.classList.add("page-mode");
      content.textContent = readerPages[readerPage] || "";

      if (controls) controls.classList.remove("hidden");

      if (counter) {
        counter.textContent = `${readerPage + 1} / ${readerPages.length}`;
      }
    } else {
      content.classList.remove("page-mode");
      content.textContent = readerPages.join("\n\n");

      if (controls) controls.classList.add("hidden");
    }

    $("prevPage")?.toggleAttribute("disabled", readerPage <= 0);

    $("nextPage")?.toggleAttribute(
      "disabled",
      readerPage >= readerPages.length - 1
    );
  }

  function changeReaderMode(mode) {
    readerMode = mode === "page" ? "page" : "scroll";

    const label = $("readerModeLabel");

    if (label) {
      label.textContent =
        readerMode === "page" ? "Leitura por páginas" : "Rolagem contínua";
    }

    renderReader();
  }

  function changePage(direction) {
    readerPage = Math.max(
      0,
      Math.min(readerPages.length - 1, readerPage + direction)
    );

    renderReader();
  }

  function bindEvents() {
    $("loginOpen")?.addEventListener("click", () => {
      setAuthMode("login");
      openDialog("authDialog");
    });

    $("signupOpen")?.addEventListener("click", () => {
      setAuthMode("signup");
      openDialog("authDialog");
    });

    $("logoutBtn")?.addEventListener("click", logout);

    $("authForm")?.addEventListener("submit", handleAuth);

    $("switchAuth")?.addEventListener("click", () => {
      setAuthMode(authMode === "login" ? "signup" : "login");
    });

    $("forgotPassword")?.addEventListener("click", recoverPassword);

    document.querySelectorAll("[data-close]").forEach((button) => {
      button.addEventListener("click", () => {
        closeDialog(button.dataset.close);
      });
    });

    ["authDialog", "bookDialog", "readerDialog"].forEach((id) => {
      const dialog = $(id);

      dialog?.addEventListener("click", (event) => {
        if (event.target === dialog) closeDialog(id);
      });
    });

    $("searchForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      searchAndRender($("searchInput")?.value || "");
    });

    document.querySelectorAll("#categoryChips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.querySelectorAll("#categoryChips .chip").forEach((item) => {
          item.classList.remove("active");
        });

        chip.classList.add("active");

        const query = chip.dataset.query || chip.textContent.trim();

        if ($("searchInput")) {
          $("searchInput").value = query;
        }

        searchAndRender(query);
      });
    });

    $("pageMode")?.addEventListener("click", () => changeReaderMode("page"));
    $("scrollMode")?.addEventListener("click", () => changeReaderMode("scroll"));
    $("prevPage")?.addEventListener("click", () => changePage(-1));
    $("nextPage")?.addEventListener("click", () => changePage(1));

    const year = $("year");
    if (year) year.textContent = new Date().getFullYear();
  }

  async function initializeAuth() {
    if (!supabaseClient) return;

    try {
      const { data, error } = await supabaseClient.auth.getSession();

      if (error) throw error;

      currentUser = data.session?.user || null;
      updateAccountUI();

      if (isLibraryPage && !currentUser) {
        renderLibrary([]);
        setAuthMode("login");

        setTimeout(() => {
          openDialog("authDialog");
          showAuthMessage("Entre na sua conta para acessar sua biblioteca.");
        }, 250);

        return;
      }

      if (isLibraryPage && currentUser) {
        await loadLibrary();
      }

      supabaseClient.auth.onAuthStateChange((_event, session) => {
        currentUser = session?.user || null;
        updateAccountUI();

        if (isLibraryPage) {
          if (currentUser) {
            loadLibrary();
          } else {
            window.location.replace("index.html");
          }
        }
      });
    } catch (error) {
      console.error("Erro ao verificar sessão:", error);

      if (isLibraryPage) {
        toast("Não foi possível verificar sua conta.");
      }
    }
  }

  async function initialize() {
    bindEvents();
    initializeSupabase();
    setAuthMode("login");

    if (!isLibraryPage) {
      loadFeatured();
    }

    if (supabaseClient) {
      await initializeAuth();
    } else if (isLibraryPage) {
      renderLibrary([]);
      setAuthMode("login");

      setTimeout(() => {
        openDialog("authDialog");
        showAuthMessage("O sistema de contas não está disponível.", true);
      }, 250);
    } else {
      renderLibrary([]);
    }
  }

  document.addEventListener("DOMContentLoaded", initialize);
})();
