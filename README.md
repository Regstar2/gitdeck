<div align="center">

# Gitdeck

Локальная панель для работы с репозиториями, задачами и запросами на слияние в GitHub, GitLab и Forgejo.

[![Platform](https://img.shields.io/badge/platform-Node.js-0A7EA4?style=for-the-badge)](#требования)
[![License](https://img.shields.io/github/license/Regstar2/gitdeck?style=for-the-badge&label=license)](LICENSE)

**Русский** · [English](README_EN.md)

[Быстрый старт](#быстрый-старт) · [Документация](#документация) · [Обратная связь](../../issues)

</div>

## О проекте

Если вы ведёте несколько проектов, начните с общего списка задач. Выберите репозитории, отфильтруйте задачи по вехе и откройте календарь, чтобы увидеть ближайшие сроки. Gitdeck запускается на вашем компьютере и открывается в браузере.

## Статус проекта

Это форк [debba/gitdeck](https://github.com/debba/gitdeck) с русским интерфейсом и дополнительными отчётами по GitHub. Инструкции ниже относятся к ветке `main`.

## Возможности

- Закрепляйте нужные репозитории и группируйте их по темам GitHub.
- Следите за задачами и запросами на слияние из нескольких аккаунтов.
- Собирайте доску Kanban по меткам и проверяйте сроки вех в календаре.
- Сравнивайте просмотры, клонирования, звёзды и форки. Выгружайте сравнение в CSV.
- Проверяйте запуски GitHub Actions и скачивания файлов релизов.

## Скриншоты

![Демонстрация Gitdeck](public/demo.gif)

## Быстрый старт

В PowerShell выполните команды ниже. Если вы уже вошли в GitHub CLI, пропустите `gh auth login`.

```powershell
git clone https://github.com/Regstar2/gitdeck.git
cd gitdeck
npm.cmd ci
npm.cmd run build
gh auth login --hostname github.com
$env:GH_AUTH_MODE = 'gh-cli'
$env:HOST = '127.0.0.1'
$env:PORT = '18761'
npm.cmd start
```

Откройте [Gitdeck](http://127.0.0.1:18761/) и выберите репозитории. Чтобы остановить сервер, нажмите Ctrl+C.

## Требования

Для этого способа запуска нужны Git, Node.js 24 с npm 11 и GitHub CLI. Отдельное приложение OAuth создавать не нужно.

## Документация

- [Запуск и проверка в Windows](WINDOWS.md)
- [Настройка аккаунтов, Docker и аналитика](REFERENCE.md)
- [История изменений](CHANGELOG.md)

## Ограничения

Набор отчётов зависит от сервиса и прав аккаунта. Для входа через GitHub CLI нужна сеть. Сводки и история хранятся на компьютере без шифрования. Не публикуйте содержимое папки `%USERPROFILE%\.gitdeck`.

## Лицензия

[MIT](LICENSE)
