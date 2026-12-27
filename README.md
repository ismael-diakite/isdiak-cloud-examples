# Sites deployed to IsDiak Cloud from GitHub Actions

Each folder of `apps` is a small site with its own `Dockerfile`. On every push to `main`, GitHub builds each image, tries it without any privilege, pushes it to the IsDiak registry, creates the site the first time or changes its image afterwards, then checks from outside that this very commit answers.

| Folder | What it shows |
| --- | --- |
| `node-stream` | Node.js without a package, a long stream, an upload |
| `python-postgres` | Flask with the PostgreSQL database of the site |
| `php-mariadb` | PHP and Apache on port 8080, not root, with MariaDB |
| `go-small` | One static program in an empty image |
| `java-petclinic` | The official Spring sample |
| `static-nginx` | A static site |

The only secret is `ISDIAK_API_KEY`: a key limited to one project, with hosting read and write, and registry write.
