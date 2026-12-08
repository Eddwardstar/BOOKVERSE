
(() => {
  "use strict";

  const config = window.BOOKVERSE_CONFIG;

  if (!config || !window.supabase) {
    console.error("Configuração do BOOKVERSE não encontrada.");
    return;
  }

  const db = window.supabase.createClient(
    config.SUPABASE_URL,
    config.SUPABASE_ANON_KEY
  );

  const elements = {
    grid: document.getElementById("libraryGrid"),
    empty: document.getElementById("libraryEmpty"),
    count: document.getElementById("libraryCount"),
    login: document.getElementById("loginOpen"),
    logout: document.getElementById("logoutBtn"),
    user: document.getElementById("userLabel"),
    theme: document.getElementById("themeToggle"),
    toast: document.getElementById("toast")
  };

  let books = [];
  let progress = [];
  let currentFilter = "all";

  function notify(message) {
    if (!elements.toast) return;

    elements.toast.textContent = message;
    elements.toast.classList.add("show");

    setTimeout(() => {
      elements.toast.classList.remove("show");
    }, 3000);
  }

  function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function getProgress(bookId) {
    return progress.find(item => item.book_id === bookId);
  }

  function updateUser(user) {
    if (elements.user) {
      elements.user.textContent =
        user?.user_metadata?.display_name ||
        user?.email ||
        "";
    }

    if (elements.login) {
      elements.login.hidden = Boolean(user);
    }

    if (elements.logout) {
      elements.logout.hidden = !user;
    }
  }

  async function checkSession() {
    const { data, error } = await db.auth.getSession();

    if (error) {
      notify("Não foi possível verificar sua sessão.");
      return null;
    }

    const user = data.session?.user || null;
    updateUser(user);

    return user;
  }

  async function loadLibrary() {
    if (elements.grid) {
      elements.grid.innerHTML =
        '<div class="loading-state">Carregando sua biblioteca...</div>';
    }

    const user = await checkSession();

    if (!user) {
      books = [];
      progress = [];

      if (elements.grid) elements.grid.innerHTML = "";
      if (elements.empty) elements.empty.hidden = false;
      if (elements.count) {
        elements.count.textContent = "Entre para acessar sua biblioteca.";
      }

      notify("Entre na sua conta para acessar seus livros.");
      return;
    }

    const [bookResult, progressResult] = await Promise.all([
      db.from("library_books").select("*").order("title"),
      db.from("reading_progress")
        .select("book_id, reading_mode, current_page, scroll_position")
        .eq("user_id", user.id)
    ]);

    if (bookResult.error) {
      console.error(bookResult.error);
      elements.grid.innerHTML = "";
      notify("Não foi possível carregar os livros.");
      return;
    }

    books = bookResult.data || [];
    progress = progressResult.data || [];

    renderLibrary();
  }

  function renderLibrary() {
    if (!elements.grid) return;

    let filtered = [...books];

    if (currentFilter === "reading") {
      filtered = filtered.filter(book => {
        const item = getProgress(book.id);
        return item && (
          Number(item.current_page) > 0 ||
          Number(item.scroll_position) > 0
        );
      });
    }

    if (currentFilter === "favorites") {
      filtered = [];
    }

    if (currentFilter === "finished") {
      filtered = [];
    }

    if (elements.count) {
      elements.count.textContent =
        `${filtered.length} ${filtered.length === 1 ? "livro" : "livros"}`;
    }

    if (filtered.length === 0) {
      elements.grid.innerHTML = "";
      if (elements.empty) {
        elements.empty.hidden = false;
        const heading = elements.empty.querySelector("h3");
        const paragraph = elements.empty.querySelector("p");

        if (heading) {
          heading.textContent = currentFilter === "all"
            ? "Sua biblioteca está vazia."
            : "Nenhum livro encontrado nesta categoria.";
        }

        if (paragraph) {
          paragraph.textContent = currentFilter === "all"
            ? "Explore o catálogo e adicione seus primeiros livros."
            : "Esta categoria ainda não possui livros.";
        }
      }
      return;
    }

    if (elements.empty) elements.empty.hidden = true;

    elements.grid.innerHTML = filtered.map(book => {
      const title = escapeHTML(book.title || "Livro sem título");
      const author = escapeHTML(book.author || "Autor desconhecido");
      const cover = escapeHTML(book.cover_url || "");
      const description = escapeHTML(book.description || "");
      const hasProgress = Boolean(getProgress(book.id));

      return `
        <article class="book-card">
          <a href="leitor.html?id=${encodeURIComponent(book.id)}"
             class="book-cover-link"
             aria-label="Abrir ${title}">
            ${
              cover
                ? `<img src="${cover}" alt="Capa de ${title}" loading="lazy">`
                : `<div class="book-cover-placeholder">BOOKVERSE</div>`
            }
          </a>

          <div class="book-card-content">
            <h3>${title}</h3>
            <p>${author}</p>
            <span class="book-metadata">
              ${hasProgress ? "Leitura iniciada" : "Na sua biblioteca"}
            </span>
            <a class="button button-primary"
               href="leitor.html?id=${encodeURIComponent(book.id)}">
              Ler livro
            </a>
          </div>
        </article>
      `;
    }).join("");
  }

  document.querySelectorAll("[data-library-filter]").forEach(button => {
    button.addEventListener("click", () => {
      document.querySelectorAll("[data-library-filter]").forEach(item => {
        item.classList.remove("active");
      });

      button.classList.add("active");
      currentFilter = button.dataset.libraryFilter;
      renderLibrary();
    });
  });

  if (elements.login) {
    elements.login.addEventListener("click", () => {
      window.location.href = "index.html";
    });
  }

  if (elements.logout) {
    elements.logout.addEventListener("click", async () => {
      const { error } = await db.auth.signOut();

      if (error) {
        notify("Não foi possível sair da conta.");
        return;
      }

      window.location.href = "index.html";
    });
  }

  if (elements.theme) {
    const savedTheme = localStorage.getItem("bookverse-theme") || "dark";
    document.documentElement.dataset.theme = savedTheme;

    elements.theme.addEventListener("click", () => {
      const nextTheme =
        document.documentElement.dataset.theme === "dark"
          ? "light"
          : "dark";

      document.documentElement.dataset.theme = nextTheme;
      localStorage.setItem("bookverse-theme", nextTheme);
    });
  }

  db.auth.onAuthStateChange(() => {
    loadLibrary();
  });

  loadLibrary();
})();
