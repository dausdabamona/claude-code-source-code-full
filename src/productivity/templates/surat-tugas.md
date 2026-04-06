---
nama: Surat Tugas
variabel: [instansi, alamat_instansi, nomor_surat, nama_pegawai, jabatan_pegawai, nip_pegawai, tujuan_tugas, tanggal_mulai, tanggal_selesai, keterangan_tugas, pengirim, jabatan_pengirim]
kategori: surat
deskripsi: Template surat tugas/penugasan pegawai
---

{{instansi}}
{{alamat_instansi}}

---

# SURAT TUGAS

**Nomor: {{nomor_surat}}**

Yang bertanda tangan di bawah ini:

| | |
|---|---|
| **Nama** | {{pengirim}} |
| **Jabatan** | {{jabatan_pengirim}} |

Dengan ini menugaskan kepada:

| | |
|---|---|
| **Nama** | {{nama_pegawai}} |
| **Jabatan** | {{jabatan_pegawai}} |
| **NIP** | {{nip_pegawai}} |

Untuk melaksanakan tugas sebagai berikut:

**Tujuan:** {{tujuan_tugas}}

**Waktu Pelaksanaan:** {{tanggal_mulai}} s/d {{tanggal_selesai}}

**Keterangan:** {{keterangan_tugas}}

Demikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab.

{{alamat_instansi}}, {{tanggal}}

{{jabatan_pengirim}},

{{pengirim}}
