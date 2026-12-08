
(() => {
  "use strict";

  const config = window.BOOKVERSE_CONFIG || {};
  const client = window.supabase?.createClient(
    config.SUPABASE_URL,
    config.SUPABASE_ANON_KEY
  );

  const $ = (id) => document.getElementById(id);

  const grid = $("libraryGrid");
  const empty = $("libraryEmpty");
  const count = $("libraryCount");
  const userLabel = $("userLabel");
  const toast = $("toast");

  let currentUser = null;
  let books = [];
  let progressByBook = {};

  function notify(message) {
    if (!toast) {
      alert(message);
      return;
    }

    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => toast.classList.remove("show"), 3200);
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function field(book, names, fallback = "") {
    for (const name of names) {
      if (book?.[name] !== undefined && book[name] !== null) {
        return book[name];
      }
    }
    return fallback;
  }

  function bookTitle(book) {
    return field(book, ["titulo", "title", "nome", "name"], "Livro sem título");
  }

  function bookAuthor(book) {
    return field(book, ["autor", "author", "autoria"], "Autor não informado");
  }

  function bookCover(book) {
    return field(book, ["cover_url", "capa_url", "thumbnail", "image_url"], "");
  }

  function bookDescription(book) {
    return field(book, ["descricao", "descrição", "description", "sinopse"], "");
  }

  function progressLabel(progress) {
    if (!progress) return "Ainda não iniciado";

    const page = Number(progress.current_page || 0);
    const scroll = Number(progress.scroll_position || 0);

    if (page > 0) return `Página ${page}`;
    if (scroll > 0) return "Leitura em andamento";
    return "Ainda não iniciado";
  }

  async function loadLibrary() {
    if (!client) {
      notify("A configuração do Supabase não foi carregada.");
      return;
    }

    if (grid) grid.innerHTML = "<p>Carregando biblioteca...</p>";

    const { data: sessionData, error: sessionError } =
      await client.auth.getSession();

    if (sessionError) {
      notify(sessionError.message);
      return;
    }

    currentUser = sessionData.session?.user || null;

    if (!currentUser) {
      if (grid) grid.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.textContent = "Entre na sua conta para acessar sua biblioteca.";
      }
      if (count) count.textContent = "0 livros";
      if (userLabel) userLabel.textContent = "Visitante";
      return;
    }

    if (userLabel) {
      userLabel.textContent =
        currentUser.user_metadata?.display_name ||
        currentUser.email ||
        "Minha conta";
    }

    const { data: bookData, error: bookError } = await client
      .from("library_books")
      .select("*");

    if (bookError) {
      console.error("Erro ao buscar livros:", bookError);
      if (grid) grid.innerHTML = "";
      notify("Não foi possível carregar os livros: " + bookError.message);
      return;
    }

    books = bookData || [];

    const { data: progressData, error: progressError } = await client
      .from("reading_progress")
      .select("book_id, reading_mode, current_page, scroll_position")
      .eq("user_id", currentUser.id);

    if (progressError) {
      console.error("Erro ao buscar progresso:", progressError);
      progressByBook = {};
    } else {
      progressByBook = {};
      (progressData || []).forEach((item) => {
        progressByBook[String(item.book_id)] = item;
      });
    }

    renderBooks();
  }

  function renderBooks() {
    if (!grid) return;

    if (count) {
      count.textContent = `${books.length} ${books.length === 1 ? "livro" : "livros"}`;
    }

    if (!books.length) {
      grid.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.textContent =
          "Sua biblioteca ainda está vazia. Os livros liberados aparecerão aqui.";
      }
      return;
    }

    if (empty) empty.hidden = true;

    grid.innerHTML = books.map((book) => {
      const id = field(book, ["id"], "");
      const title = bookTitle(book);
      const author = bookAuthor(book);
      const cover = bookCover(book);
      const description = bookDescription(book);
      const progress = progressByBook[String(id)];
      const coverHTML = cover
        ? `<img src="${escapeHTML(cover)}" alt="Capa de ${escapeHTML(title)}" loading="lazy">`
        : `<div class="library-cover-placeholder">BOOKVERSE</div>`;

      return `
        <article class="book-card library-book-card">
          <a class="book-cover" href="leitor.html?id=${encodeURIComponent(id)}">
            ${coverHTML}
          </a>
          <div class="book-info">
            <h3>${escapeHTML(title)}</h3>
            <p>${escapeHTML(author)}</p>
            <p class="library-progress">${escapeHTML(progressLabel(progress))}</p>
            <p class="book-description">${escapeHTML(description).slice(0, 150)}</p>
            <a class="button button-primary" href="leitor.html?id=${encodeURIComponent(id)}">
              ${progress ? "Continuar lendo" : "Começar a ler"}
            </a>
          </div>
        </article>
      `;
    }).join("");
  }

  async function signOut() {
    const { error } = await client.auth.signOut();
    if (error) {
      notify(error.message);
      return;
    }
    window.location.href = "index.html";
  }

  $("logoutBtn")?.addEventListener("click", signOut);

  $("loginOpen")?.addEventListener("click", () => {
    window.location.href = "index.html";
  });

  $("themeToggle")?.addEventListener("click", () => {
    document.documentElement.classList.toggle("light-theme");
    document.body.classList.toggle("light-theme");
    const light = document.documentElement.classList.contains("light-theme");
    localStorage.setItem("bookverse-theme", light ? "light" : "dark");
  });

  const savedTheme = localStorage.getItem("bookverse-theme");
  if (savedTheme === "light") {
    document.documentElement.classList.add("light-theme");
    document.body.classList.add("light-theme");
  }

  client?.auth.onAuthStateChange(() => {
    loadLibrary();
  });

  loadLibrary();
})();
