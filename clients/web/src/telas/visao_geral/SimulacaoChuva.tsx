import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { FormEvent, useEffect, useRef, useState } from 'react';

import { mensagemErro } from '../../erros';
import { rotuloNivel } from '../../rotulos';
import { obterPainel, Painel, simularChuva } from './api';
import { esperarMudancaDeNivel } from './simulacao';

const VALOR_MAXIMO_MM = 300;

type Situacao =
    | { tipo: 'parada' }
    | { tipo: 'enviando' }
    | { tipo: 'aguardando'; acumuladoMm: number }
    | { tipo: 'mudou'; acumuladoMm: number; de: string; para: string; segundos: number }
    | { tipo: 'igual'; acumuladoMm: number; nivel: string }
    | { tipo: 'erro'; mensagem: string };

interface Props {
    painel: Painel;
    /** Região escolhida no mapa ou na lista, se houver. */
    selecionada: string | null;
    /** Recarrega o painel da tela depois que o nível mudar. */
    aoTerminar: () => void;
}

const mm = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/**
 * Demonstração do fluxo assíncrono (docs/parte4/contrato-simulacao-chuva.md): grava
 * chuva no Monitoramento, o Risco avalia o acumulado de 72 h pela fila e o panorama muda
 * pelo projetor. Fica dentro do modo bastidores.
 */
export function SimulacaoChuva({ painel, selecionada, aoTerminar }: Props) {
    const [regiaoId, setRegiaoId] = useState(selecionada ?? painel.regioes[0]?.regiaoId ?? '');
    const [valor, setValor] = useState('40');
    const [situacao, setSituacao] = useState<Situacao>({ tipo: 'parada' });
    const montado = useRef(true);

    useEffect(() => {
        if (selecionada) setRegiaoId(selecionada);
    }, [selecionada]);
    useEffect(
        () => () => {
            montado.current = false;
        },
        []
    );

    const valorMm = Number(valor.replace(',', '.'));
    const valido = regiaoId !== '' && valorMm > 0 && valorMm <= VALOR_MAXIMO_MM;
    const ocupada = situacao.tipo === 'enviando' || situacao.tipo === 'aguardando';

    async function simular(evento: FormEvent) {
        evento.preventDefault();
        const nivelAntes = painel.regioes.find((r) => r.regiaoId === regiaoId)?.nivelAtencao;
        if (!valido || !nivelAntes) return;
        setSituacao({ tipo: 'enviando' });
        try {
            const inicio = Date.now();
            const acumulado = await simularChuva(regiaoId, valorMm);
            if (!montado.current) return;
            setSituacao({ tipo: 'aguardando', acumuladoMm: acumulado.valorMm });
            const nivelNovo = await esperarMudancaDeNivel(obterPainel, regiaoId, nivelAntes);
            if (!montado.current) return;
            setSituacao(
                nivelNovo
                    ? {
                          tipo: 'mudou',
                          acumuladoMm: acumulado.valorMm,
                          de: nivelAntes,
                          para: nivelNovo,
                          segundos: Math.round((Date.now() - inicio) / 1000),
                      }
                    : { tipo: 'igual', acumuladoMm: acumulado.valorMm, nivel: nivelAntes }
            );
            if (nivelNovo) aoTerminar();
        } catch (erro) {
            if (montado.current) setSituacao({ tipo: 'erro', mensagem: mensagemErro(erro) });
        }
    }

    return (
        <Paper component="form" onSubmit={simular} sx={{ p: 2, mt: 2 }}>
            <Typography sx={{ fontWeight: 600 }}>Simulação de chuva</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                POST /web/v1/simulacoes/chuva → Monitoramento grava a leitura e publica
                AcumuladoAtualizado → Risco avalia o acumulado de 72 h (30, 60 e 90 mm) e emite a
                sinalização → o projetor muda o nível no modelo de leitura.
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'flex-start' }}>
                <TextField
                    select
                    size="small"
                    label="Região"
                    value={regiaoId}
                    onChange={(e) => setRegiaoId(e.target.value)}
                    disabled={ocupada}
                    sx={{ minWidth: 220 }}
                >
                    {painel.regioes.map((r) => (
                        <MenuItem key={r.regiaoId} value={r.regiaoId}>
                            {r.nome} · {rotuloNivel(r.nivelAtencao)}
                        </MenuItem>
                    ))}
                </TextField>
                <TextField
                    size="small"
                    label="Chuva (mm)"
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    disabled={ocupada}
                    error={valor !== '' && !(valorMm > 0 && valorMm <= VALOR_MAXIMO_MM)}
                    helperText={`maior que 0 e até ${VALOR_MAXIMO_MM}`}
                    inputProps={{ inputMode: 'decimal' }}
                    sx={{ width: 160 }}
                />
                <Button type="submit" variant="contained" disabled={!valido || ocupada}>
                    Simular chuva
                </Button>
            </Box>
            <Box sx={{ mt: 1.5 }}>
                {situacao.tipo === 'enviando' && <Andamento texto="Enviando ao Monitoramento…" />}
                {situacao.tipo === 'aguardando' && (
                    <Andamento
                        texto={`Acumulado de ${mm(situacao.acumuladoMm)} mm em 72 h. Aguardando o Risco avaliar…`}
                    />
                )}
                {situacao.tipo === 'mudou' && (
                    <Alert severity="success">
                        Acumulado de {mm(situacao.acumuladoMm)} mm em 72 h: o nível passou de{' '}
                        {rotuloNivel(situacao.de)} para {rotuloNivel(situacao.para)} em{' '}
                        {situacao.segundos} s.
                    </Alert>
                )}
                {situacao.tipo === 'igual' && (
                    <Alert severity="info">
                        Acumulado de {mm(situacao.acumuladoMm)} mm em 72 h: o nível continua{' '}
                        {rotuloNivel(situacao.nivel)}. O Risco só emite quando o acumulado pede um
                        nível mais grave que o atual.
                    </Alert>
                )}
                {situacao.tipo === 'erro' && <Alert severity="error">{situacao.mensagem}</Alert>}
            </Box>
        </Paper>
    );
}

function Andamento({ texto }: { texto: string }) {
    return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <CircularProgress size={16} />
            <Typography variant="body2">{texto}</Typography>
        </Box>
    );
}
