<?php
// A counter of visits in the MariaDB database of the site.
header("X-Commit: " . getenv("COMMIT"));
header("Content-Type: text/plain; charset=utf-8");
header("Cache-Control: no-store");
$url = parse_url(getenv("DATABASE_URL"));
$dsn = sprintf("mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4", $url["host"], $url["port"] ?? 3306, rawurldecode(ltrim($url["path"], "/")));
$database = new PDO($dsn, rawurldecode($url["user"]), rawurldecode($url["pass"]), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 5]);
$database->exec("create table if not exists visit (id bigint auto_increment primary key, at timestamp default current_timestamp)");
$database->exec("insert into visit () values ()");
printf("PHP %s and %s, visit %d, commit %s\n", PHP_VERSION, $database->query("select version()")->fetchColumn(), $database->query("select count(*) from visit")->fetchColumn(), getenv("COMMIT"));
