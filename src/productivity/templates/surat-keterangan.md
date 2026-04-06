---
nama: Surat Keterangan
variabel: [instansi, alamat_instansi, nomor_surat, nama_yang_bersangkutan, tempat_lahir, tanggal_lahir, alamat_yang_bersangkutan, pekerjaan, keperluan, keterangan_tambahan, pengirim, jabatan_pengirim]
kategori: surat
deskripsi: Template surat keterangan untuk berbagai keperluan
---

{{instansi}}
{{alamat_instansi}}

---

# SURAT KETERANGAN

**Nomor: {{nomor_surat}}**

Yang bertanda tangan di bawah ini:

| | |
|---|---|
| **Nama** | {{pengirim}} |
| **Jabatan** | {{jabatan_pengirim}} |

Dengan ini menerangkan bahwa:

| | |
|---|---|
| **Nama** | {{nama_yang_bersangkutan}} |
| **Tempat/Tgl Lahir** | {{tempat_lahir}}, {{tanggal_lahir}} |
| **Alamat** | {{alamat_yang_bersangkutan}} |
| **Pekerjaan** | {{pekerjaan}} |

Adalah benar yang bersangkutan sebagaimana tersebut di atas. Surat keterangan ini dibuat untuk keperluan **{{keperluan}}**.

{{keterangan_tambahan}}

Demikian surat keterangan ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.

{{alamat_instansi}}, {{tanggal}}

{{jabatan_pengirim}},

{{pengirim}}
